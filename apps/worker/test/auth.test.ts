import { env } from "cloudflare:test";
import { actorFromSession, createAuth } from "@altpress/auth";
import { createDb, eq, passkey, session, user, verification } from "@altpress/db";
import { createTestOutbox, type TestOutbox } from "@altpress/email";
import { beforeEach, describe, expect, it } from "vitest";

// The migration SQL, read as text. Statements are split the way drizzle-kit writes them.
const migrationFiles = import.meta.glob("../../../packages/db/migrations/*.sql", {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;

async function migrate() {
  for (const path of Object.keys(migrationFiles).sort()) {
    for (const statement of (migrationFiles[path] as string).split("--> statement-breakpoint")) {
      if (statement.trim()) await env.DB.prepare(statement).run();
    }
  }
}

const BASE_URL = "http://localhost:8787";
const db = () => createDb(env.DB);
const OWNER_EMAIL = "owner@example.com";

let outbox: TestOutbox;
let auth: ReturnType<typeof createAuth>;

// The test database is not reset between tests, so start each test with empty tables.
beforeEach(async () => {
  for (const table of [
    "passkey",
    "account",
    "session",
    "verification",
    "settings",
    "secrets",
    "agent_keys",
    "agent_runs",
    "research_packs",
    "newsletter_drafts",
    "post_search",
    "post_tags",
    "post_redirects",
    "categories",
    "term_redirects",
    "tags",
    "posts",
    "media",
    "approval_requests",
    "activity_entries",
    "subscribers",
    "consents",
    "email_links",
    "erased_emails",
    "issue_mail_events",
    "issues",
    "topics",
    "site_views",
    "user",
  ])
    await env.DB.prepare(`DROP TABLE IF EXISTS "${table}"`).run();
  await migrate();
  outbox = createTestOutbox({ ENV: "test" });
  auth = createAuth({
    db: db(),
    email: outbox,
    secret: "made-up-test-secret-that-is-long-enough-123456",
    baseURL: BASE_URL,
  });
});

async function addUser(email: string, role: "owner" | "editor" | "author" | "reader" = "owner") {
  const [row] = await db()
    .insert(user)
    .values({ name: "Example Person", email, emailVerified: true, role })
    .returning();
  return row as typeof user.$inferSelect;
}

const requestHeaders = (extra: Record<string, string> = {}) =>
  new Headers({ origin: BASE_URL, host: "localhost:8787", ...extra });

/** Asks for a link, reads it from the outbox and returns the link and its token. */
async function requestLink(email: string, extra: Record<string, string> = {}) {
  await auth.api.signInMagicLink({ body: { email }, headers: requestHeaders(extra) });
  const message = outbox.messages.at(-1);
  const url = message?.text.match(/https?:\/\/\S+/)?.[0] ?? "";
  return { message, url, token: new URL(url || BASE_URL).searchParams.get("token") ?? "" };
}

/** Opens a link. Returns the cookie header a browser would send next, or "" when it was refused. */
async function openLink(token: string, extra: Record<string, string> = {}) {
  const response = await auth.api.magicLinkVerify({
    query: { token },
    headers: requestHeaders(extra),
    asResponse: true,
  });
  const cookie = response.headers
    .getSetCookie()
    .map((line) => line.split(";")[0])
    .filter((pair) => pair?.includes("session_token"))
    .join("; ");
  return { response, cookie };
}

async function signIn(email = OWNER_EMAIL) {
  const { token } = await requestLink(email);
  const { cookie } = await openLink(token);
  expect(cookie).not.toBe("");
  return cookie;
}

describe("magic link sign-in", () => {
  it("signs in an existing person with the emailed link", async () => {
    const owner = await addUser(OWNER_EMAIL);
    const { message, url } = await requestLink(OWNER_EMAIL);
    expect(message?.to).toBe(OWNER_EMAIL);
    expect(url).toContain(`${BASE_URL}/auth/magic-link/verify`);
    expect(message?.idempotencyKey).toBeTruthy();

    const cookie = await signIn();
    const current = await auth.api.getSession({ headers: requestHeaders({ cookie }) });
    expect(current?.user.id).toBe(owner.id);
    expect(actorFromSession(current)).toEqual({ type: "user", id: owner.id, role: "owner" });
  });

  it("sends no email and makes no account for an address that is not a user", async () => {
    await addUser(OWNER_EMAIL);
    await auth.api.signInMagicLink({
      body: { email: "stranger@example.com" },
      headers: requestHeaders(),
    });
    expect(outbox.messages).toHaveLength(0);
    expect(await db().select().from(user)).toHaveLength(1);
  });

  it("answers the same way for a known and an unknown address", async () => {
    await addUser(OWNER_EMAIL);
    const known = await auth.api.signInMagicLink({
      body: { email: OWNER_EMAIL },
      headers: requestHeaders(),
    });
    const unknown = await auth.api.signInMagicLink({
      body: { email: "stranger@example.com" },
      headers: requestHeaders(),
    });
    expect(unknown).toEqual(known);
  });

  it("works once", async () => {
    await addUser(OWNER_EMAIL);
    const { token } = await requestLink(OWNER_EMAIL);
    expect((await openLink(token)).cookie).not.toBe("");
    expect((await openLink(token)).cookie).toBe("");
  });

  it("lasts 15 minutes", async () => {
    await addUser(OWNER_EMAIL);
    const before = Date.now();
    const { token } = await requestLink(OWNER_EMAIL);
    const [row] = await db().select().from(verification);
    const minutes = ((row?.expiresAt.getTime() ?? 0) - before) / 60_000;
    expect(minutes).toBeGreaterThan(14.9);
    expect(minutes).toBeLessThan(15.1);

    await db()
      .update(verification)
      .set({ expiresAt: new Date(Date.now() - 1_000) });
    expect((await openLink(token)).cookie).toBe("");
  });

  it("keeps only a hash of the token in the database", async () => {
    await addUser(OWNER_EMAIL);
    const { token } = await requestLink(OWNER_EMAIL);
    expect(token).not.toBe("");
    const rows = await db().select().from(verification);
    expect(JSON.stringify(rows)).not.toContain(token);
  });

  it("gives every record an ID from our generator", async () => {
    await addUser(OWNER_EMAIL);
    await signIn();
    const [sessionRow] = await db().select().from(session);
    expect(sessionRow?.id).toMatch(/^ses_[0-9A-Za-z]{24}$/);
  });

  it("does not store an IP address or a user agent", async () => {
    await addUser(OWNER_EMAIL);
    const extra = { "x-forwarded-for": "203.0.113.77", "user-agent": "ExampleBrowser/9.9" };
    const { token } = await requestLink(OWNER_EMAIL, extra);
    expect((await openLink(token, extra)).cookie).not.toBe("");

    const everything = JSON.stringify([
      await db().select().from(session),
      await db().select().from(verification),
      await db().select().from(user),
    ]);
    expect(everything).not.toContain("203.0.113.77");
    expect(everything).not.toContain("ExampleBrowser");
  });

  it("has no password sign-in and no password sign-up", async () => {
    await addUser(OWNER_EMAIL);
    await expect(
      auth.api.signInEmail({
        body: { email: OWNER_EMAIL, password: "a-made-up-password" },
        headers: requestHeaders(),
      }),
    ).rejects.toThrow();
    await expect(
      auth.api.signUpEmail({
        body: { email: "new@example.com", password: "a-made-up-password", name: "New Person" },
        headers: requestHeaders(),
      }),
    ).rejects.toThrow();
    expect(await db().select().from(user)).toHaveLength(1);
  });
});

describe("roles", () => {
  it("a person cannot change their own role", async () => {
    await addUser("reader@example.org", "reader");
    const cookie = await signIn("reader@example.org");
    await auth.api
      .updateUser({
        body: { role: "owner", name: "Renamed" } as { name: string },
        headers: requestHeaders({ cookie }),
      })
      .catch(() => undefined);
    const [row] = await db().select().from(user).where(eq(user.email, "reader@example.org"));
    expect(row?.role).toBe("reader");
  });

  it("turns a session into an actor with the person's role", async () => {
    for (const role of ["owner", "editor", "author", "reader"] as const) {
      const row = await addUser(`${role}@example.net`, role);
      const cookie = await signIn(`${role}@example.net`);
      const current = await auth.api.getSession({ headers: requestHeaders({ cookie }) });
      expect(actorFromSession(current)).toEqual({ type: "user", id: row.id, role });
    }
  });

  it("gives no actor without a session, and treats an unknown role as a reader", () => {
    expect(actorFromSession(null)).toBeNull();
    expect(actorFromSession({ user: { id: "usr_x", role: "superuser" } })).toEqual({
      type: "user",
      id: "usr_x",
      role: "reader",
    });
    expect(actorFromSession({ user: { id: "usr_x" } })).toEqual({
      type: "user",
      id: "usr_x",
      role: "reader",
    });
  });
});

describe("passkeys", () => {
  it("lists the passkeys of a signed-in person through the passkey table", async () => {
    const owner = await addUser(OWNER_EMAIL);
    const cookie = await signIn();
    expect(await auth.api.listPasskeys({ headers: requestHeaders({ cookie }) })).toEqual([]);

    await db().insert(passkey).values({
      userId: owner.id,
      publicKey: "made-up-public-key",
      credentialID: "made-up-credential",
      counter: 0,
      deviceType: "singleDevice",
      backedUp: false,
    });
    const list = await auth.api.listPasskeys({ headers: requestHeaders({ cookie }) });
    expect(list).toHaveLength(1);
    expect(list[0]?.id).toMatch(/^pky_[0-9A-Za-z]{24}$/);
  });

  it("can start a passkey sign-in", async () => {
    const options = await auth.api.generatePasskeyAuthenticationOptions({
      headers: requestHeaders(),
    });
    expect(options.challenge).toBeTruthy();
  });
});
