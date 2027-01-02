import { env } from "cloudflare:test";
import {
  type Actor,
  CoreError,
  getSetting,
  listActivity,
  recordActivity,
  setSetting,
} from "@altpress/core";
import { activityEntries, createDb, eq, settings } from "@altpress/db";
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

const db = () => createDb(env.DB);
const owner: Actor = { type: "user", id: "usr_00000000000000000000000a", role: "owner" };
const editor: Actor = { type: "user", id: "usr_00000000000000000000000b", role: "editor" };
const key: Actor = {
  type: "agent_key",
  id: "key_00000000000000000000000c",
  scopes: ["drafts:write"],
};
const system: Actor = { type: "system" };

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
});

async function refusal(promise: Promise<unknown>): Promise<CoreError> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(CoreError);
    return error as CoreError;
  }
  throw new Error("Expected the call to be refused.");
}

describe("activity log", () => {
  it("records who did what", async () => {
    await recordActivity(db(), editor, {
      action: "post.created",
      targetType: "post",
      targetId: "pst_00000000000000000000000d",
      details: { title: "Hello" },
    });
    const [row] = await db().select().from(activityEntries);
    expect(row).toMatchObject({
      actorType: "user",
      actorId: "usr_00000000000000000000000b",
      action: "post.created",
      targetType: "post",
      targetId: "pst_00000000000000000000000d",
    });
    expect(row?.id).toMatch(/^act_[0-9A-Za-z]{24}$/);
    expect(JSON.parse(row?.details ?? "")).toEqual({ title: "Hello" });
  });

  it("records an agent key and the system with their own actor type", async () => {
    await recordActivity(db(), key, { action: "draft.created" });
    await recordActivity(db(), system, { action: "cron.ran" });
    const rows = await db().select().from(activityEntries);
    expect(rows.map((r) => [r.actorType, r.actorId]).sort()).toEqual([
      ["agent_key", "key_00000000000000000000000c"],
      ["system", null],
    ]);
  });

  it("lists newest first, a page at a time, with no gaps and no repeats", async () => {
    for (let i = 0; i < 7; i++) {
      await db()
        .insert(activityEntries)
        .values({ at: new Date(1_000 + (i % 3)), actorType: "system", action: `step.${i}` });
    }
    const seen: string[] = [];
    let cursor: string | undefined;
    let pages = 0;
    do {
      const page = await listActivity(db(), owner, { limit: 3, ...(cursor ? { cursor } : {}) });
      expect(page.items.length).toBeLessThanOrEqual(3);
      seen.push(...page.items.map((item) => item.action));
      cursor = page.nextCursor ?? undefined;
      pages++;
    } while (cursor);
    expect(pages).toBe(3);
    expect(seen.sort()).toEqual([0, 1, 2, 3, 4, 5, 6].map((i) => `step.${i}`));

    const all = await listActivity(db(), owner, { limit: 100 });
    const times = all.items.map((item) => item.at.getTime());
    expect(times).toEqual([...times].sort((a, b) => b - a));
  });

  it("uses 50 as the default page size and returns no cursor on the last page", async () => {
    for (let i = 0; i < 51; i++)
      await db().insert(activityEntries).values({ actorType: "system", action: "x" });
    const first = await listActivity(db(), owner, {});
    expect(first.items).toHaveLength(50);
    expect(first.nextCursor).not.toBeNull();
    const second = await listActivity(db(), owner, { cursor: first.nextCursor as string });
    expect(second.items).toHaveLength(1);
    expect(second.nextCursor).toBeNull();
  });

  it("caps the page size at 100", async () => {
    for (let i = 0; i < 101; i++)
      await db().insert(activityEntries).values({ actorType: "system", action: "x" });
    const page = await listActivity(db(), owner, { limit: 5000 });
    expect(page.items).toHaveLength(100);
  });

  it("refuses a cursor it did not make", async () => {
    const error = await refusal(listActivity(db(), owner, { cursor: "not-a-cursor" }));
    expect(error).toMatchObject({ code: "invalid_input", field: "cursor" });
  });

  it("only the owner may read it", async () => {
    await recordActivity(db(), editor, { action: "post.created" });
    for (const actor of [editor, key, system]) {
      const error = await refusal(listActivity(db(), actor, {}));
      expect(error.code).toBe("not_allowed");
    }
  });
});

describe("settings", () => {
  it("returns null for a setting that was never set", async () => {
    expect(await getSetting(db(), owner, "site.name")).toBeNull();
  });

  it("saves and reads back text, numbers, booleans and objects", async () => {
    for (const value of ["My press", 3, false, { a: [1, 2] }]) {
      await setSetting(db(), owner, "site.value", value);
      expect(await getSetting(db(), owner, "site.value")).toEqual(value);
    }
  });

  it("changes the same row on a second save", async () => {
    await setSetting(db(), owner, "site.name", "One");
    await setSetting(db(), owner, "site.name", "Two");
    // Only the `site.name` row: every save also raises the content version, which has its own row.
    expect(await db().select().from(settings).where(eq(settings.key, "site.name"))).toHaveLength(1);
    expect(await getSetting(db(), owner, "site.name")).toBe("Two");
  });

  it("writes an activity entry for each change, and never puts the value in it", async () => {
    await setSetting(db(), owner, "site.name", "Private value");
    const [row] = await db().select().from(activityEntries);
    expect(row).toMatchObject({
      actorType: "user",
      action: "settings.updated",
      targetType: "setting",
      targetId: "site.name",
    });
    expect(row?.details).not.toContain("Private value");
  });

  it("refuses everyone but the owner, and changes nothing", async () => {
    for (const actor of [editor, key, system]) {
      expect((await refusal(setSetting(db(), actor, "site.name", "x"))).code).toBe("not_allowed");
      expect((await refusal(getSetting(db(), actor, "site.name"))).code).toBe("not_allowed");
    }
    expect(await db().select().from(settings)).toHaveLength(0);
    expect(await db().select().from(activityEntries)).toHaveLength(0);
  });

  it("refuses a bad key or a value that cannot be saved", async () => {
    for (const bad of ["", "Site.Name", "site name", "1site", "site..name", "a".repeat(101)]) {
      const error = await refusal(setSetting(db(), owner, bad, "x"));
      expect(error, bad).toMatchObject({ code: "invalid_input", field: "key" });
    }
    const error = await refusal(setSetting(db(), owner, "site.name", undefined));
    expect(error).toMatchObject({ code: "invalid_input", field: "value" });
    expect(await db().select().from(settings)).toHaveLength(0);
  });

  it("saves the setting and its log entry together, or neither", async () => {
    // A trigger makes the log insert fail. The setting must not be saved either.
    await env.DB.prepare(
      "CREATE TRIGGER fail_log BEFORE INSERT ON activity_entries BEGIN SELECT RAISE(ABORT, 'no log'); END",
    ).run();
    await expect(setSetting(db(), owner, "site.name", "x")).rejects.toThrow();
    expect(await db().select().from(settings)).toHaveLength(0);
  });
});
