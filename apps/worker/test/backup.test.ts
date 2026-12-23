import { env } from "cloudflare:test";
import { createAuth } from "@altpress/auth";
import {
  assertCanReadBackups,
  backupColumns,
  createAgentKey,
  listBackupTables,
  recordBackupDownload,
} from "@altpress/core";
import {
  account,
  activityEntries,
  createDb,
  eq,
  posts,
  session,
  subscribers,
  user,
  verification,
} from "@altpress/db";
import { createTestOutbox } from "@altpress/email";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import {
  BACKUP_HOUR_UTC,
  BACKUP_KEEP,
  BACKUP_RETRY_MS,
  backupKey,
  keyForDate,
  listBackups,
  pruneBackups,
  runBackup,
  saveStream,
} from "../src/backup";
import { runClock } from "../src/clock";
import { resetDatabase } from "./migrate";
import { readZip, textOf } from "./zip-reader";

const BASE_URL = "http://localhost:8787";
const AUTH_SECRET = "made-up-test-secret-that-is-long-enough-123456";
const MASTER_KEY = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
const owner = { type: "user", id: "usr_00000000000000000000000a", role: "owner" } as const;
const testEnv = {
  ...env,
  ENV: "test",
  SITE_URL: BASE_URL,
  BETTER_AUTH_SECRET: AUTH_SECRET,
  MASTER_KEY,
} as unknown as Env;
const db = () => createDb(env.DB);
const app = createApp();

/** After the backup hour, so the clock will run one. */
const NIGHT = new Date("2026-12-23T22:00:00Z");
const KEY = backupKey(NIGHT);

async function signIn(email: string, role: "owner" | "editor" | "author") {
  await db().insert(user).values({ name: "Example Person", email, emailVerified: true, role });
  const outbox = createTestOutbox({ ENV: "test" });
  const auth = createAuth({ db: db(), email: outbox, secret: AUTH_SECRET, baseURL: BASE_URL });
  const headers = new Headers({ origin: BASE_URL, host: "localhost:8787" });
  await auth.api.signInMagicLink({ body: { email }, headers });
  const url = outbox.messages.at(-1)?.text.match(/https?:\/\/\S+/)?.[0] ?? "";
  const token = new URL(url || BASE_URL).searchParams.get("token") ?? "";
  const response = await auth.api.magicLinkVerify({ query: { token }, headers, asResponse: true });
  return response.headers
    .getSetCookie()
    .map((line) => line.split(";")[0])
    .filter((pair) => pair?.includes("session_token"))
    .join("; ");
}

async function clearBackups() {
  const listed = await env.BUCKET.list({ prefix: "backups/" });
  if (listed.objects.length > 0) await env.BUCKET.delete(listed.objects.map((item) => item.key));
}

async function readBackup(key = KEY) {
  const object = await env.BUCKET.get(key);
  if (!object) throw new Error("No backup.");
  return readZip(new Uint8Array(await object.arrayBuffer()));
}

const lines = (data: Uint8Array | undefined) =>
  textOf(data)
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line) as Record<string, unknown>);

const SECRET_WORDS = {
  sessionToken: "made-up-session-token-1234",
  magicLink: "made-up-magic-link-value-5678",
  accessToken: "made-up-provider-access-token",
  refreshToken: "made-up-provider-refresh-token",
  idToken: "made-up-provider-id-token",
  passwordHash: "made-up-password-hash-value",
  confirmHash: "made-up-confirm-link-hash",
};

async function fillSite() {
  const [person] = await db()
    .insert(user)
    .values({ name: "Example Person", email: "owner@example.test", role: "owner" })
    .returning();
  await db().insert(posts).values({
    title: "Hello",
    slug: "hello",
    content: '{"type":"doc","content":[]}',
    createdByType: "user",
    createdById: owner.id,
  });
  await db().insert(subscribers).values({
    email: "ann@example.test",
    status: "pending",
    requestedAt: new Date(),
    tokenHash: SECRET_WORDS.confirmHash,
  });
  await db()
    .insert(session)
    .values({
      userId: person?.id ?? "",
      token: SECRET_WORDS.sessionToken,
      expiresAt: new Date(Date.now() + 100_000),
    });
  await db()
    .insert(verification)
    .values({
      identifier: "magic",
      value: SECRET_WORDS.magicLink,
      expiresAt: new Date(Date.now() + 100_000),
    });
  await db()
    .insert(account)
    .values({
      accountId: "google-1",
      providerId: "google",
      userId: person?.id ?? "",
      accessToken: SECRET_WORDS.accessToken,
      refreshToken: SECRET_WORDS.refreshToken,
      idToken: SECRET_WORDS.idToken,
      password: SECRET_WORDS.passwordHash,
    });
}

beforeEach(async () => {
  await resetDatabase();
  await clearBackups();
});

describe("what a backup holds", () => {
  it("lists our tables, sorted, without the sign-in tables, the search index or SQLite's own", async () => {
    const tables = await listBackupTables(db());
    expect(tables).toEqual([...tables].sort());
    for (const name of [
      "posts",
      "subscribers",
      "user",
      "secrets",
      "settings",
      "consents",
      "account",
    ]) {
      expect(tables, name).toContain(name);
    }
    for (const name of ["session", "verification", "post_search"]) {
      expect(tables, name).not.toContain(name);
    }
    expect(tables.some((name) => name.startsWith("post_search_"))).toBe(false);
    expect(tables.some((name) => name.startsWith("sqlite_") || name.startsWith("d1_"))).toBe(false);
  });

  it("leaves out the tables Cloudflare and Drizzle keep for themselves", async () => {
    // D1 itself refuses a table that starts with `_cf_`, so that name cannot be tested here.
    const own = ["d1_extra", "__drizzle_extra"];
    for (const name of own) await env.DB.prepare(`create table "${name}" (id integer)`).run();
    try {
      const tables = await listBackupTables(db());
      for (const name of own) expect(tables, name).not.toContain(name);
      expect(tables).toContain("posts");
    } finally {
      // Only the two test tables made above. They are not part of the schema.
      for (const name of own) await env.DB.prepare(`drop table "${name}"`).run();
    }
  });

  it("leaves out the columns that hold a sign-in token, a password hash or a confirm hash", async () => {
    const accountColumns = await backupColumns(db(), "account");
    for (const name of ["access_token", "refresh_token", "id_token", "password"]) {
      expect(accountColumns, name).not.toContain(name);
    }
    expect(accountColumns).toContain("account_id");
    const subscriberColumns = await backupColumns(db(), "subscribers");
    expect(subscriberColumns).not.toContain("token_hash");
    expect(subscriberColumns).toContain("email");
    expect(await backupColumns(db(), "posts")).toContain("content");
  });
});

describe("runBackup", () => {
  it("does nothing before the backup hour", async () => {
    const early = new Date("2026-12-23T20:59:00Z");
    expect(await runBackup(db(), env.BUCKET, early)).toBe("not_yet");
    expect(await env.BUCKET.head(backupKey(early))).toBeNull();
    expect(BACKUP_HOUR_UTC).toBe(21);
    expect(await runBackup(db(), env.BUCKET, new Date("2026-12-23T21:00:00Z"))).toBe("made");
  });

  it("makes one zip with the schema, every table and a manifest", async () => {
    await fillSite();
    expect(await runBackup(db(), env.BUCKET, NIGHT)).toBe("made");
    const object = await env.BUCKET.head(KEY);
    expect(object?.httpMetadata?.contentType).toBe("application/zip");
    const files = await readBackup();
    const names = [...files.keys()];
    expect(names).toContain("README.txt");
    expect(names).toContain("schema.sql");
    expect(names).toContain("manifest.json");
    expect(names).toContain("data/posts.ndjson");
    expect(names).toContain("data/subscribers.ndjson");
    expect(names.some((name) => name.includes("session") || name.includes("verification"))).toBe(
      false,
    );
    expect(names.some((name) => name.includes("post_search"))).toBe(false);

    expect(lines(files.get("data/posts.ndjson"))).toEqual([
      expect.objectContaining({ title: "Hello", slug: "hello" }),
    ]);
    expect(lines(files.get("data/subscribers.ndjson"))).toEqual([
      expect.objectContaining({ email: "ann@example.test", status: "pending" }),
    ]);
    const schema = textOf(files.get("schema.sql"));
    expect(schema).toContain("CREATE TABLE `posts`");
    expect(schema).toContain("CREATE INDEX");
    expect(schema).not.toContain("post_search");
    expect(schema).not.toContain("CREATE TABLE `session`");
  });

  it("holds none of the tokens, links or hashes that were left out", async () => {
    await fillSite();
    await runBackup(db(), env.BUCKET, NIGHT);
    const files = await readBackup();
    for (const [name, data] of files) {
      for (const [what, word] of Object.entries(SECRET_WORDS)) {
        expect(textOf(data), `${what} in ${name}`).not.toContain(word);
      }
    }
    // The account row itself is there, without its tokens.
    const [row] = lines(files.get("data/account.ndjson"));
    expect(row).toMatchObject({ account_id: "google-1", provider_id: "google" });
    expect(row).not.toHaveProperty("access_token");
    expect(row).not.toHaveProperty("password");
  });

  it("writes row counts in the manifest and in the log, and no row in the log", async () => {
    await fillSite();
    await runBackup(db(), env.BUCKET, NIGHT);
    const files = await readBackup();
    const manifest = JSON.parse(textOf(files.get("manifest.json"))) as {
      format: number;
      madeAt: string;
      tables: Record<string, { rows: number; columns: string[] }>;
      leftOut: { tables: string[]; columns: Record<string, string[]> };
    };
    expect(manifest.format).toBe(1);
    expect(manifest.madeAt).toBe(NIGHT.toISOString());
    expect(manifest.tables.posts?.rows).toBe(1);
    expect(manifest.tables.subscribers?.columns).not.toContain("token_hash");
    expect(manifest.leftOut.tables).toEqual(["session", "verification"]);
    expect(manifest.leftOut.columns.account).toContain("password");
    const rows = Object.values(manifest.tables).reduce((sum, item) => sum + item.rows, 0);

    const [entry] = await db()
      .select()
      .from(activityEntries)
      .where(eq(activityEntries.action, "backup.created"));
    expect(entry?.actorType).toBe("system");
    expect(entry?.actorId).toBeNull();
    expect(entry?.targetId).toBe(KEY);
    // Exactly these three counts. Nothing else goes in the log.
    expect(JSON.parse(entry?.details ?? "{}")).toEqual({
      tables: Object.keys(manifest.tables).length,
      rows,
      bytes: (await env.BUCKET.head(KEY))?.size,
    });
    // Written at the clock's time, so the wait after a failure is counted on the same clock.
    expect(entry?.at.getTime()).toBe(NIGHT.getTime());
    expect(entry?.details).not.toMatch(/example\.test|Hello/);
  });

  it("reads a table of more than one page, with no row lost or repeated", async () => {
    for (let start = 0; start < 503; start += 9) {
      await db()
        .insert(subscribers)
        .values(
          Array.from({ length: Math.min(9, 503 - start) }, (_, i) => ({
            email: `reader${start + i}@example.test`,
            status: "confirmed" as const,
            requestedAt: new Date(),
          })),
        );
    }
    await runBackup(db(), env.BUCKET, NIGHT);
    const rows = lines((await readBackup()).get("data/subscribers.ndjson"));
    expect(rows).toHaveLength(503);
    expect(new Set(rows.map((row) => row.email)).size).toBe(503);
  });

  it("makes the backup only once a day", async () => {
    expect(await runBackup(db(), env.BUCKET, NIGHT)).toBe("made");
    const first = await env.BUCKET.head(KEY);
    expect(await runBackup(db(), env.BUCKET, new Date(NIGHT.getTime() + 600_000))).toBe("exists");
    expect((await env.BUCKET.head(KEY))?.etag).toBe(first?.etag);
    const entries = await db()
      .select()
      .from(activityEntries)
      .where(eq(activityEntries.action, "backup.created"));
    expect(entries).toHaveLength(1);
    // The next day is a new backup.
    expect(await runBackup(db(), env.BUCKET, new Date("2026-12-24T21:30:00Z"))).toBe("made");
    expect((await listBackups(env.BUCKET)).map((item) => item.date)).toEqual([
      "2026-12-24",
      "2026-12-23",
    ]);
  });

  it("is started by the 5-minute clock when it is given the bucket, and not without it", async () => {
    await runClock(db(), NIGHT);
    expect(await env.BUCKET.head(KEY)).toBeNull();
    await runClock(db(), NIGHT, env.BUCKET);
    expect(await env.BUCKET.head(KEY)).not.toBeNull();
  });

  it("cuts a big file into equal parts and saves every byte", async () => {
    // R2 wants parts of at least 5 MiB, so the site needs more than that in it.
    const big = JSON.stringify({ type: "doc", note: "x".repeat(1_800_000) });
    for (let i = 0; i < 4; i += 1) {
      await db()
        .insert(posts)
        .values({
          title: `Big ${i}`,
          slug: `big-${i}`,
          content: big,
          createdByType: "user",
          createdById: owner.id,
        });
    }
    expect(await runBackup(db(), env.BUCKET, NIGHT, { partBytes: 5 * 1024 * 1024 })).toBe("made");
    const size = (await env.BUCKET.head(KEY))?.size ?? 0;
    expect(size).toBeGreaterThan(5 * 1024 * 1024);
    const rows = lines((await readBackup()).get("data/posts.ndjson"));
    expect(rows).toHaveLength(4);
    expect(String(rows[0]?.content)).toBe(big);
  });
});

/** A bucket that fails in a chosen way, and remembers what was done to it. */
function brokenBucket(failAt: "create" | "part" | "complete" | "head") {
  const calls: string[] = [];
  const upload = {
    uploadPart: async () => {
      calls.push("part");
      if (failAt === "part") throw new Error("the storage is down");
      return { partNumber: 1, etag: "x" };
    },
    complete: async () => {
      calls.push("complete");
      if (failAt === "complete") throw new Error("the storage is down");
    },
    abort: async () => {
      calls.push("abort");
    },
  };
  const bucket = {
    head: async () => {
      if (failAt === "head") throw new Error("the storage is down");
      return null;
    },
    createMultipartUpload: async () => {
      calls.push("create");
      if (failAt === "create") throw new Error("the storage is down");
      return upload;
    },
    list: async () => ({ objects: [], truncated: false }),
    delete: async () => {},
  } as unknown as R2Bucket;
  return { bucket, calls };
}

describe("when the backup fails", () => {
  it("writes backup.failed with a fixed word, makes no file, and tells the clock it failed", async () => {
    const { bucket } = brokenBucket("create");
    expect(await runBackup(db(), bucket, NIGHT)).toBe("failed");
    const [entry] = await db()
      .select()
      .from(activityEntries)
      .where(eq(activityEntries.action, "backup.failed"));
    expect(entry?.actorType).toBe("system");
    expect(JSON.parse(entry?.details ?? "{}")).toEqual({ reason: "backup_failed" });
    expect(entry?.details).not.toContain("storage");
    expect(await env.BUCKET.head(KEY)).toBeNull();
  });

  it("stops the upload when a part fails, so no half file is left", async () => {
    const { bucket, calls } = brokenBucket("part");
    expect(await runBackup(db(), bucket, NIGHT)).toBe("failed");
    expect(calls).toContain("abort");
    expect(calls).not.toContain("complete");
  });

  it("stops the upload when the last step fails", async () => {
    const { bucket, calls } = brokenBucket("complete");
    expect(await runBackup(db(), bucket, NIGHT)).toBe("failed");
    expect(calls.at(-1)).toBe("abort");
  });

  it("does not throw when the storage cannot even be asked", async () => {
    const { bucket } = brokenBucket("head");
    expect(await runBackup(db(), bucket, NIGHT)).toBe("failed");
  });

  it("waits an hour after a failure, then tries again", async () => {
    const { bucket } = brokenBucket("create");
    expect(await runBackup(db(), bucket, NIGHT)).toBe("failed");
    const soon = new Date(NIGHT.getTime() + 5 * 60_000);
    expect(await runBackup(db(), env.BUCKET, soon)).toBe("waiting");
    expect(await env.BUCKET.head(KEY)).toBeNull();
    const later = new Date(NIGHT.getTime() + BACKUP_RETRY_MS + 60_000);
    expect(await runBackup(db(), env.BUCKET, later)).toBe("made");
  });
});

describe("saveStream", () => {
  it("saves a stream of any size in equal parts, and an empty one", async () => {
    const part = 5 * 1024 * 1024;
    const bytes = new Uint8Array(part * 2 + 1234).map((_, i) => i % 251);
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        // Pieces that do not line up with the parts.
        controller.enqueue(bytes.subarray(0, 1_000_000));
        controller.enqueue(bytes.subarray(1_000_000, part + 7));
        controller.enqueue(bytes.subarray(part + 7));
        controller.close();
      },
    });
    expect(await saveStream(env.BUCKET, "backups/test-a", stream, part)).toBe(bytes.length);
    const saved = new Uint8Array(
      (await (await env.BUCKET.get("backups/test-a"))?.arrayBuffer()) ?? [],
    );
    expect(saved.length).toBe(bytes.length);
    expect(saved.every((value, i) => value === bytes[i])).toBe(true);

    const empty = new ReadableStream<Uint8Array>({ start: (controller) => controller.close() });
    expect(await saveStream(env.BUCKET, "backups/test-b", empty, part)).toBe(0);
    expect((await env.BUCKET.head("backups/test-b"))?.size).toBe(0);
    await env.BUCKET.delete(["backups/test-a", "backups/test-b"]);
  });
});

async function putFake(name: string) {
  await env.BUCKET.put(name, "x");
}

describe("keeping the newest backups", () => {
  it("removes the oldest beyond the limit and touches nothing else", async () => {
    for (let day = 1; day <= 16; day += 1) {
      await putFake(`backups/2026-12-${String(day).padStart(2, "0")}.zip`);
    }
    await putFake("backups/notes.txt");
    await putFake("backups/2026-12-05.zip.bak");
    await putFake("media/med_x");
    expect(BACKUP_KEEP).toBe(14);
    expect(await pruneBackups(env.BUCKET)).toBe(2);
    const dates = (await listBackups(env.BUCKET)).map((item) => item.date);
    expect(dates).toHaveLength(14);
    expect(dates[0]).toBe("2026-12-16");
    expect(dates.at(-1)).toBe("2026-12-03");
    for (const name of ["backups/notes.txt", "backups/2026-12-05.zip.bak", "media/med_x"]) {
      expect(await env.BUCKET.head(name), name).not.toBeNull();
    }
    await env.BUCKET.delete(["backups/notes.txt", "backups/2026-12-05.zip.bak", "media/med_x"]);
  });

  it("runs after a new backup, so the new one counts", async () => {
    for (let day = 1; day <= 5; day += 1) {
      await putFake(`backups/2026-12-${String(day).padStart(2, "0")}.zip`);
    }
    await runBackup(db(), env.BUCKET, NIGHT, { keep: 3 });
    expect((await listBackups(env.BUCKET)).map((item) => item.date)).toEqual([
      "2026-12-23",
      "2026-12-05",
      "2026-12-04",
    ]);
  });

  it("does not turn a failed clean-up into a failed backup", async () => {
    const real = env.BUCKET;
    const bucket = new Proxy(real, {
      get(target, prop) {
        if (prop === "list") return async () => Promise.reject(new Error("list failed"));
        const value = Reflect.get(target, prop) as unknown;
        return typeof value === "function" ? value.bind(target) : value;
      },
    });
    expect(await runBackup(db(), bucket, NIGHT)).toBe("made");
  });
});

describe("keyForDate", () => {
  it("accepts only a plain date", () => {
    expect(keyForDate("2026-12-23")).toBe("backups/2026-12-23.zip");
    for (const bad of ["", "2026-12-2", "../secret", "2026-12-23.zip", "2026-12-23/x", "latest"]) {
      expect(keyForDate(bad), bad).toBeNull();
    }
  });
});

describe("/api/v1/backups", () => {
  const get = (path: string, headers: Record<string, string>) =>
    app.request(`${BASE_URL}/api/v1/backups${path}`, { headers }, testEnv);

  it("lists the backups, newest first, with the plan", async () => {
    await runBackup(db(), env.BUCKET, NIGHT);
    await runBackup(db(), env.BUCKET, new Date("2026-12-24T22:00:00Z"));
    const cookie = await signIn("owner@example.test", "owner");
    const res = await get("", { cookie });
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = (await res.json()) as {
      data: { date: string; size: number; madeAt: string }[];
      keep: number;
      hourUtc: number;
    };
    expect(body.data.map((item) => item.date)).toEqual(["2026-12-24", "2026-12-23"]);
    expect(body.data[0]?.size).toBeGreaterThan(100);
    expect(new Date(body.data[0]?.madeAt ?? "").getTime()).not.toBeNaN();
    expect(body.keep).toBe(14);
    expect(body.hourUtc).toBe(21);
    expect(Object.keys(body.data[0] ?? {}).sort()).toEqual(["date", "madeAt", "size"]);
  });

  it("gives an empty list when there is no backup yet", async () => {
    const cookie = await signIn("owner@example.test", "owner");
    const body = (await (await get("", { cookie })).json()) as { data: unknown[] };
    expect(body.data).toEqual([]);
  });

  it("sends a backup as a file, with or without .zip, and logs the download", async () => {
    await fillSite();
    await runBackup(db(), env.BUCKET, NIGHT);
    const cookie = await signIn("owner2@example.test", "owner");
    for (const path of ["/2026-12-23", "/2026-12-23.zip"]) {
      const res = await get(path, { cookie });
      expect(res.status, path).toBe(200);
      expect(res.headers.get("content-type")).toBe("application/zip");
      expect(res.headers.get("content-disposition")).toBe(
        'attachment; filename="altpress-backup-2026-12-23.zip"',
      );
      expect(res.headers.get("cache-control")).toBe("no-store");
      expect(res.headers.get("x-content-type-options")).toBe("nosniff");
      const files = readZip(new Uint8Array(await res.arrayBuffer()));
      expect(files.has("manifest.json")).toBe(true);
    }
    const entries = await db()
      .select()
      .from(activityEntries)
      .where(eq(activityEntries.action, "backup.downloaded"));
    expect(entries).toHaveLength(2);
    expect(entries[0]?.targetId).toBe(KEY);
    expect(entries[0]?.actorType).toBe("user");
  });

  it("answers 404 for a date with no backup, and for a name that is not a date", async () => {
    const cookie = await signIn("owner@example.test", "owner");
    for (const path of ["/2026-01-01", "/latest", "/..%2Fmedia%2Fx", "/2026-12-23.zip.zip"]) {
      const res = await get(path, { cookie });
      expect(res.status, path).toBe(404);
    }
    const entries = await db()
      .select()
      .from(activityEntries)
      .where(eq(activityEntries.action, "backup.downloaded"));
    expect(entries).toHaveLength(0);
  });

  it("is for the owner only: an editor, a key and a signed-out call are refused", async () => {
    await runBackup(db(), env.BUCKET, NIGHT);
    const editor = await signIn("editor@example.test", "editor");
    const key = await createAgentKey(db(), owner, {
      name: "Reader",
      scopes: ["subscribers:read", "posts:read"],
    });
    for (const path of ["", "/2026-12-23"]) {
      expect((await get(path, { cookie: editor })).status, path).toBe(403);
      expect((await get(path, { authorization: `Bearer ${key.secret}` })).status, path).toBe(401);
      expect((await get(path, {})).status, path).toBe(401);
    }
    const entries = await db()
      .select()
      .from(activityEntries)
      .where(eq(activityEntries.action, "backup.downloaded"));
    expect(entries).toHaveLength(0);
  });
});

describe("the service layer, called without the routes", () => {
  const editor = { type: "user", id: "usr_00000000000000000000000b", role: "editor" } as const;
  const key = {
    type: "agent_key",
    id: "key_000000000000000000000001",
    scopes: ["subscribers:read"],
  } as const;

  it("refuses everyone but the owner", async () => {
    for (const actor of [editor, key, { type: "system" } as const]) {
      expect(() => assertCanReadBackups(actor)).toThrow();
      await expect(recordBackupDownload(db(), actor, KEY)).rejects.toMatchObject({
        code: "not_allowed",
      });
    }
    expect(() => assertCanReadBackups(owner)).not.toThrow();
  });
});
