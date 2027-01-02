import { env } from "cloudflare:test";
import {
  account,
  activityEntries,
  createDb,
  desc,
  eq,
  session,
  settings,
  sql,
  user,
  verification,
} from "@altpress/db";
import { beforeEach, describe, expect, it } from "vitest";

// The migration and seed SQL, read as text. Statements are split the way drizzle-kit writes them.
const migrationFiles = import.meta.glob("../../../packages/db/migrations/*.sql", {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;
const seedFiles = import.meta.glob("../../../packages/db/seed/seed.sql", {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;

async function runSql(text: string) {
  for (const statement of text.split("--> statement-breakpoint")) {
    if (statement.trim()) await env.DB.prepare(statement).run();
  }
}

async function migrate() {
  for (const path of Object.keys(migrationFiles).sort())
    await runSql(migrationFiles[path] as string);
}

const ID_PATTERN = (prefix: string) => new RegExp(`^${prefix}_[0-9A-Za-z]{24}$`);
const db = () => createDb(env.DB);

async function addUser(email: string, role?: "owner" | "editor" | "author" | "reader") {
  const [row] = await db()
    .insert(user)
    .values({ name: "Example Person", email, ...(role ? { role } : {}) })
    .returning();
  if (!row) throw new Error("insert failed");
  return row;
}

// The test database is not reset between tests, so start each test from nothing.
// Tables that point at `user` go first.
const OUR_TABLES = [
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
  "post_redirects",
  "post_tags",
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
];

beforeEach(async () => {
  for (const table of OUR_TABLES) await env.DB.prepare(`DROP TABLE IF EXISTS ${table}`).run();
  await migrate();
});

describe("tables", () => {
  it("creates the tables for sign-in, settings and the activity log", async () => {
    const { results } = await env.DB.prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE '\\_%' ESCAPE '\\' AND name NOT LIKE 'sqlite%' ORDER BY name",
    ).all<{ name: string }>();
    const names = results.map((r) => r.name).filter((n) => n !== "d1_migrations");
    expect(names).toEqual([
      "account",
      "activity_entries",
      "agent_keys",
      "agent_runs",
      "approval_requests",
      "categories",
      "consents",
      "email_links",
      "erased_emails",
      "issue_mail_events",
      "issues",
      "media",
      "newsletter_drafts",
      "passkey",
      "post_redirects",
      "post_search",
      "post_search_config",
      "post_search_content",
      "post_search_data",
      "post_search_docsize",
      "post_search_idx",
      "post_tags",
      "posts",
      "research_packs",
      "secrets",
      "session",
      "settings",
      "site_views",
      "subscribers",
      "tags",
      "term_redirects",
      "topics",
      "user",
      "verification",
    ]);
  });

  // Better Auth cannot start without session.ip_address and session.user_agent (D-022).
  // Mridu approved this change to the old "no such column" test. It stays strict:
  // those two columns may exist only on `session`, and they can never hold a value.
  it("has an IP or device column only on session, and only the two Better Auth needs", async () => {
    const { results } = await env.DB.prepare(
      "SELECT m.name AS tbl, p.name AS col FROM sqlite_master m, pragma_table_info(m.name) p WHERE m.type = 'table'",
    ).all<{ tbl: string; col: string }>();
    expect(results.length).toBeGreaterThan(10);
    const found = results.filter((r) =>
      /(^|_)ip(_|$)|ipaddress|user_?agent|useragent/i.test(r.col),
    );
    expect(found.map((r) => `${r.tbl}.${r.col}`).sort()).toEqual([
      "session.ip_address",
      "session.user_agent",
    ]);
  });

  it("refuses to save an IP address or a device description in a session", async () => {
    const u = await addUser("session-owner@example.com");
    const insert = (column: string, value: string | null) =>
      env.DB.prepare(
        `INSERT INTO session (id, user_id, token, expires_at, created_at, updated_at, ${column}) VALUES (?, ?, ?, 1, 1, 1, ?)`,
      )
        .bind(
          `ses_${Math.random().toString(36).slice(2, 26).padEnd(24, "0")}`,
          u.id,
          `tok-${Math.random()}`,
          value,
        )
        .run();

    await expect(insert("ip_address", "203.0.113.5")).rejects.toThrow(/must stay empty/);
    await expect(insert("user_agent", "ExampleBrowser/1.0")).rejects.toThrow(/must stay empty/);
    await insert("ip_address", null);

    // Changing a session later is refused too.
    await expect(
      env.DB.prepare("UPDATE session SET ip_address = '203.0.113.5'").run(),
    ).rejects.toThrow(/must stay empty/);
    await expect(
      env.DB.prepare("UPDATE session SET user_agent = 'ExampleBrowser/1.0'").run(),
    ).rejects.toThrow(/must stay empty/);
  });
});

describe("IDs", () => {
  it("makes IDs with the right prefix when none is given", async () => {
    const u = await addUser("a@example.com");
    expect(u.id).toMatch(ID_PATTERN("usr"));

    const [s] = await db()
      .insert(session)
      .values({ userId: u.id, token: "made-up-token-1", expiresAt: new Date(Date.now() + 60_000) })
      .returning();
    expect(s?.id).toMatch(ID_PATTERN("ses"));

    const [a] = await db()
      .insert(account)
      .values({ userId: u.id, accountId: "x", providerId: "credential" })
      .returning();
    expect(a?.id).toMatch(ID_PATTERN("acc"));

    const [v] = await db()
      .insert(verification)
      .values({
        identifier: "a@example.com",
        value: "made-up",
        expiresAt: new Date(Date.now() + 60_000),
      })
      .returning();
    expect(v?.id).toMatch(ID_PATTERN("ver"));

    const [e] = await db()
      .insert(activityEntries)
      .values({ actorType: "user", actorId: u.id, action: "post.created" })
      .returning();
    expect(e?.id).toMatch(ID_PATTERN("act"));
  });
});

describe("users", () => {
  it("makes a new user a reader unless told otherwise", async () => {
    expect((await addUser("a@example.com")).role).toBe("reader");
    expect((await addUser("b@example.com", "owner")).role).toBe("owner");
  });

  it("refuses a role that is not owner, editor, author or reader", async () => {
    await expect(
      env.DB.prepare(
        "INSERT INTO user (id, name, email, role, created_at, updated_at) VALUES (?, ?, ?, ?, 1, 1)",
      )
        .bind("usr_000000000000000000000009", "Example", "c@example.com", "admin")
        .run(),
    ).rejects.toThrow();
  });

  it("refuses two users with the same email", async () => {
    await addUser("a@example.com");
    await expect(addUser("a@example.com")).rejects.toThrow();
  });

  it("keeps times as dates", async () => {
    const before = Date.now();
    const u = await addUser("a@example.com");
    expect(u.createdAt).toBeInstanceOf(Date);
    expect(u.createdAt.getTime()).toBeGreaterThanOrEqual(before - 1000);
  });

  it("removes sessions and accounts when the user is deleted", async () => {
    const u = await addUser("a@example.com");
    await db()
      .insert(session)
      .values({ userId: u.id, token: "made-up-token-2", expiresAt: new Date(Date.now() + 60_000) });
    await db().insert(account).values({ userId: u.id, accountId: "x", providerId: "credential" });
    await db().delete(user).where(eq(user.id, u.id));
    expect(await db().select().from(session)).toHaveLength(0);
    expect(await db().select().from(account)).toHaveLength(0);
  });

  it("refuses a session for a user that does not exist", async () => {
    await expect(
      db()
        .insert(session)
        .values({
          userId: "usr_nobody",
          token: "made-up-token-3",
          expiresAt: new Date(Date.now() + 60_000),
        }),
    ).rejects.toThrow();
  });
});

describe("settings", () => {
  it("saves a value, then changes it", async () => {
    const save = (value: string) =>
      db()
        .insert(settings)
        .values({ key: "site.name", value })
        .onConflictDoUpdate({ target: settings.key, set: { value, updatedAt: new Date() } });
    await save('"First"');
    await save('"Second"');
    const rows = await db().select().from(settings);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.value).toBe('"Second"');
  });
});

describe("activity log", () => {
  it("lists newest first, and the list uses an index", async () => {
    for (let i = 0; i < 3; i++) {
      await db()
        .insert(activityEntries)
        .values({
          actorType: "system",
          action: `test.${i}`,
          at: new Date(1_700_000_000_000 + i * 1000),
        });
    }
    const rows = await db()
      .select()
      .from(activityEntries)
      .orderBy(desc(activityEntries.at), desc(activityEntries.id))
      .limit(2);
    expect(rows.map((r) => r.action)).toEqual(["test.2", "test.1"]);

    const { results } = await env.DB.prepare(
      "EXPLAIN QUERY PLAN SELECT * FROM activity_entries ORDER BY at DESC, id DESC LIMIT 2",
    ).all<{ detail: string }>();
    expect(results.map((r) => r.detail).join(" ")).toMatch(/USING (COVERING )?INDEX/);
    expect(results.map((r) => r.detail).join(" ")).not.toMatch(/TEMP B-TREE/);
  });

  it("refuses an actor type that is not user, agent_key or system", async () => {
    await expect(
      env.DB.prepare(
        "INSERT INTO activity_entries (id, at, actor_type, action, details) VALUES (?, 1, ?, ?, '{}')",
      )
        .bind("act_000000000000000000000009", "robot", "x")
        .run(),
    ).rejects.toThrow();
  });
});

describe("sample data", () => {
  it("loads, with only made-up people", async () => {
    const seed = Object.values(seedFiles)[0];
    expect(seed).toBeTruthy();
    await runSql(seed as string);

    const users = await db().select().from(user);
    expect(users.map((u) => u.role).sort()).toEqual(["author", "editor", "owner", "reader"]);
    for (const u of users) {
      expect(u.id).toMatch(ID_PATTERN("usr"));
      expect(u.email).toMatch(/@example\.(com|org)$/);
    }
    expect((await db().select().from(settings)).length).toBeGreaterThan(0);
    const [count] = await db().select({ n: sql<number>`count(*)` }).from(activityEntries);
    expect(count?.n).toBeGreaterThan(0);
  });
});
