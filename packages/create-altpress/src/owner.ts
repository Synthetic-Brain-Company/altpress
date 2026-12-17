import { generateId } from "@altpress/ids";

const LINK_MINUTES = 15;
const TOKEN_CHARS = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";

export interface OwnerInput {
  email: string;
  name: string;
  /** The site address, for example https://example.com. */
  siteUrl: string;
  /** Milliseconds since 1970. */
  now: number;
}

export interface OwnerPlan {
  /** SQL with `?` marks. Text goes in `params`. Numbers are part of the SQL. */
  statements: { sql: string; params: string[] }[];
  /** The first sign-in link. It works once and lasts 15 minutes. */
  signInLink: string;
}

function newToken(): string {
  // 32 letters from 52. 256 does not divide by 52, so skip the few bytes that would bias a letter.
  let token = "";
  while (token.length < 32) {
    for (const byte of crypto.getRandomValues(new Uint8Array(32))) {
      if (byte < 52 * 4 && token.length < 32) token += TOKEN_CHARS[byte % 52];
    }
  }
  return token;
}

function base64Url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

/** How Better Auth stores a magic link token: SHA-256, base64url, no padding (verified in a test). */
async function storedIdentifier(token: string): Promise<string> {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return `magic-link:${base64Url(new Uint8Array(hash))}`;
}

/**
 * The first owner and their first sign-in link.
 * Email is not set up yet on a new site, so the setup command makes the link itself.
 * It is shown only in the owner's own terminal. It is never logged or saved anywhere else.
 */
export async function planOwner(input: OwnerInput): Promise<OwnerPlan> {
  const token = newToken();
  const now = Math.trunc(input.now);
  const expires = now + LINK_MINUTES * 60 * 1000;
  const email = input.email.trim().toLowerCase();
  return {
    statements: [
      {
        sql: `INSERT INTO "user" (id, name, email, email_verified, role, created_at, updated_at) VALUES (?, ?, ?, 1, 'owner', ${now}, ${now})`,
        params: [generateId("usr"), input.name.trim(), email],
      },
      {
        sql: `INSERT INTO verification (id, identifier, value, expires_at, created_at, updated_at) VALUES (?, ?, ?, ${expires}, ${now}, ${now})`,
        params: [
          generateId("ver"),
          await storedIdentifier(token),
          JSON.stringify({ type: "magic-link", email }),
        ],
      },
    ],
    signInLink: `${input.siteUrl.replace(/\/+$/, "")}/auth/magic-link/verify?token=${token}&callbackURL=${encodeURIComponent("/admin/")}`,
  };
}
