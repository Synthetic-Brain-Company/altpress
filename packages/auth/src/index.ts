import type { Actor, Role } from "@altpress/core";
import {
  account,
  type Db,
  eq,
  passkey as passkeyTable,
  session,
  user,
  verification,
} from "@altpress/db";
import { type EmailProvider, renderTransactional } from "@altpress/email";
import { generateId } from "@altpress/ids";
import { passkey } from "@better-auth/passkey";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { magicLink } from "better-auth/plugins/magic-link";

export interface AuthOptions {
  db: Db;
  email: EmailProvider;
  /** The BETTER_AUTH_SECRET Worker secret. */
  secret: string;
  /** The site's address, for example https://example.com. Sign-in links and passkeys use it. */
  baseURL: string;
  /** The name a passkey prompt shows. */
  siteName?: string;
}

const MAGIC_LINK_MINUTES = 15;

/** The prefix for each table Better Auth writes to. IDs are made by `generateId`, never by the library. */
const ID_PREFIXES: Record<string, string> = {
  user: "usr",
  session: "ses",
  account: "acc",
  verification: "ver",
  passkey: "pky",
};

const ROLES: readonly Role[] = ["owner", "editor", "author", "reader"];

async function sha256Hex(text: string): Promise<string> {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

/**
 * Sign-in for one site. Magic link and passkey only, with no password.
 * Only a person who already has an account gets a link: the setup command makes the owner,
 * and the owner invites everyone else. No IP address is read or stored.
 */
export function createAuth(options: AuthOptions) {
  const { db, email } = options;

  return betterAuth({
    secret: options.secret,
    baseURL: options.baseURL,
    // Routes under /auth/* go to Better Auth (docs/ARCHITECTURE.md).
    basePath: "/auth",
    database: drizzleAdapter(db, {
      provider: "sqlite",
      schema: { user, session, account, verification, passkey: passkeyTable },
    }),
    emailAndPassword: { enabled: false },
    user: {
      additionalFields: {
        // `input: false` means a sign-in request can never set it. Only our own code changes a role.
        role: { type: "string", required: false, defaultValue: "reader", input: false },
      },
    },
    // A signed copy of the session in a cookie for 1 minute saves database reads.
    session: { cookieCache: { enabled: true, maxAge: 60 } },
    advanced: {
      ipAddress: { disableIpTracking: true },
      database: {
        generateId: ({ model }) => {
          const prefix = ID_PREFIXES[model];
          if (!prefix) throw new Error(`No ID prefix for the "${model}" table.`);
          return generateId(prefix);
        },
      },
    },
    databaseHooks: {
      session: {
        create: {
          // Whatever Better Auth read from the request, no IP address or device description is saved.
          before: async (data) => ({ data: { ...data, ipAddress: null, userAgent: null } }),
        },
      },
    },
    plugins: [
      magicLink({
        expiresIn: MAGIC_LINK_MINUTES * 60,
        // A stranger cannot make an account by asking for a link.
        disableSignUp: true,
        storeToken: "hashed",
        async sendMagicLink({ email: address, url, token }) {
          // Say nothing for an unknown address, so nobody can use this to find who has an account
          // or to send mail to other people.
          const [known] = await db
            .select({ id: user.id })
            .from(user)
            .where(eq(user.email, address));
          if (!known) return;
          await email.send({
            to: address,
            subject: "Your sign-in link",
            html: await renderTransactional({
              siteName: options.siteName ?? "AltPress",
              preview: "Your sign-in link",
              heading: "Sign in",
              paragraphs: [
                `Tap the button to sign in. It works once and stops working after ${MAGIC_LINK_MINUTES} minutes.`,
                "If you did not ask for this, ignore this email. Nobody can sign in without the link.",
              ],
              button: { label: "Sign in", url },
            }),
            text: [
              "Open this link to sign in. It works once and stops working after 15 minutes.",
              "",
              url,
              "",
              "If you did not ask for this, ignore this email. Nobody can sign in without the link.",
            ].join("\n"),
            idempotencyKey: `magic-link-${await sha256Hex(token)}`,
          });
        },
      }),
      passkey({ rpName: options.siteName ?? "AltPress" }),
    ],
  });
}

export type Auth = ReturnType<typeof createAuth>;

/** The part of a Better Auth session that `actorFromSession` reads. */
export interface SessionLike {
  user: { id: string; role?: unknown };
}

/** Turns a session into the actor that `packages/core` checks. An unknown role counts as a reader. */
export function actorFromSession(current: SessionLike | null | undefined): Actor | null {
  if (!current) return null;
  const role = ROLES.find((known) => known === current.user.role) ?? "reader";
  return { type: "user", id: current.user.id, role };
}
