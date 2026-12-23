import { env } from "cloudflare:test";
import { createAuth } from "@altpress/auth";
import {
  createAgentKey,
  csvLine,
  EXPORT_PAGE_SIZE,
  eraseSubscriber,
  exportSubscribersPage,
  saveSecret,
  setReadingInsights,
  wasErased,
} from "@altpress/core";
import { createKeyRing } from "@altpress/crypto";
import {
  activityEntries,
  consents,
  createDb,
  eq,
  erasedEmails,
  subscribers,
  user,
} from "@altpress/db";
import { createTestOutbox } from "@altpress/email";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { resetDatabase } from "./migrate";

const BASE_URL = "http://localhost:8787";
const AUTH_SECRET = "made-up-test-secret-that-is-long-enough-123456";
const randomKey = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
const MASTER_KEY = randomKey();
const FINGERPRINT_KEY = randomKey();
const RING = createKeyRing([{ version: 1, key: MASTER_KEY }]);
const API_KEY = "made-up-resend-key-for-tests";
const owner = { type: "user", id: "usr_00000000000000000000000a", role: "owner" } as const;

const testEnv = {
  ...env,
  ENV: "test",
  SITE_URL: BASE_URL,
  BETTER_AUTH_SECRET: AUTH_SECRET,
  MASTER_KEY,
  FINGERPRINT_KEY,
} as unknown as Env;
const db = () => createDb(env.DB);

/** Resend calls the app made, and what the fake answers next. */
let resendCalls: { method: string; path: string }[] = [];
let resendStatus = 200;
const fakeFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  resendCalls.push({ method: init?.method ?? "GET", path: new URL(String(input)).pathname });
  return new Response(JSON.stringify({}), { status: resendStatus });
}) as typeof fetch;
const app = createApp({ settings: { resendFetch: () => fakeFetch } });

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

const request = (method: string, path: string, headers: Record<string, string>) =>
  app.request(`${BASE_URL}/api/v1/subscribers${path}`, { method, headers }, testEnv);

async function addReader(
  email: string,
  options: { synced?: boolean; status?: "confirmed" | "pending"; at?: number } = {},
) {
  const at = new Date(options.at ?? Date.now() - 100_000);
  const [row] = await db()
    .insert(subscribers)
    .values({
      email,
      status: options.status ?? "confirmed",
      requestedAt: at,
      createdAt: at,
      confirmedAt: options.status === "pending" ? null : at,
      resendSyncedAt: options.synced === false ? null : at,
    })
    .returning();
  return row as { id: string; email: string };
}

beforeEach(async () => {
  await resetDatabase();
  resendCalls = [];
  resendStatus = 200;
  await saveSecret(db(), RING, owner, "resend.apiKey", API_KEY);
});

describe("GET /api/v1/subscribers/export.csv", () => {
  it("sends every reader of every status as a CSV file, oldest first", async () => {
    await addReader("first@example.test", { at: 1_000_000 });
    await addReader("second@example.test", { status: "pending", at: 2_000_000 });
    await addReader("third@example.test", { at: 3_000_000 });
    const third = await db()
      .select()
      .from(subscribers)
      .where(eq(subscribers.email, "third@example.test"));
    await setReadingInsights(db(), third[0]?.id ?? "", true);
    const cookie = await signIn("owner@example.test", "owner");
    const res = await request("GET", "/export.csv", { cookie });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("text/csv; charset=utf-8");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("content-disposition")).toMatch(
      /^attachment; filename="subscribers-\d{4}-\d{2}-\d{2}\.csv"$/,
    );
    const lines = (await res.text()).split("\r\n");
    expect(lines[0]).toBe("id,email,status,source,joined_at,confirmed_at,reading_insights");
    expect(lines[1]).toContain(",first@example.test,confirmed,");
    expect(lines[2]).toContain(",second@example.test,pending,");
    expect(lines[3]).toContain(",third@example.test,confirmed,");
    expect(lines[1]?.endsWith(",no")).toBe(true);
    expect(lines[3]?.endsWith(",yes")).toBe(true);
    expect(lines).toHaveLength(5);
    expect(lines[4]).toBe("");
  });

  it("writes the log entry with a count and no address", async () => {
    await addReader("first@example.test");
    const cookie = await signIn("owner@example.test", "owner");
    await request("GET", "/export.csv", { cookie });
    const [entry] = await db()
      .select()
      .from(activityEntries)
      .where(eq(activityEntries.action, "subscribers.exported"));
    expect(JSON.parse(entry?.details ?? "{}")).toEqual({ rows: 1 });
    expect(entry?.details).not.toContain("example.test");
  });

  it("keeps a spreadsheet from running a formula in an address", async () => {
    await addReader("=cmd@example.test");
    const cookie = await signIn("owner@example.test", "owner");
    const text = await (await request("GET", "/export.csv", { cookie })).text();
    expect(text).toContain(",'=cmd@example.test,");
    expect(text).not.toContain(",=cmd@example.test,");
  });

  it("reads past the first page, with no reader lost or repeated", async () => {
    const count = EXPORT_PAGE_SIZE + 3;
    const at = Date.now() - 1_000_000;
    for (let start = 0; start < count; start += 10) {
      await db()
        .insert(subscribers)
        .values(
          Array.from({ length: Math.min(10, count - start) }, (_, i) => ({
            email: `reader${start + i}@example.test`,
            status: "confirmed" as const,
            // Some share the same time on purpose: the cursor must break ties by ID.
            requestedAt: new Date(at + Math.floor((start + i) / 4)),
            createdAt: new Date(at + Math.floor((start + i) / 4)),
          })),
        );
    }
    const cookie = await signIn("owner@example.test", "owner");
    const lines = (await (await request("GET", "/export.csv", { cookie })).text())
      .split("\r\n")
      .filter(Boolean);
    expect(lines).toHaveLength(count + 1);
    const emails = lines.slice(1).map((line) => line.split(",")[1]);
    expect(new Set(emails).size).toBe(count);
  });

  it("is for the owner only: an editor, a key and a signed-out call are refused", async () => {
    await addReader("first@example.test");
    const editor = await signIn("editor@example.test", "editor");
    const key = await createAgentKey(db(), owner, {
      name: "Reader",
      scopes: ["subscribers:read"],
    });
    expect((await request("GET", "/export.csv", { cookie: editor })).status).toBe(403);
    expect(
      (await request("GET", "/export.csv", { authorization: `Bearer ${key.secret}` })).status,
    ).toBe(403);
    expect((await request("GET", "/export.csv", {})).status).toBe(401);
  });
});

describe("DELETE /api/v1/subscribers/:id", () => {
  it("removes the contact at Resend, then the reader and their choices, and keeps only a stamp", async () => {
    const reader = await addReader("gone@example.test");
    const other = await addReader("stays@example.test");
    await setReadingInsights(db(), reader.id, true);
    await setReadingInsights(db(), other.id, true);
    const cookie = await signIn("owner@example.test", "owner");
    const res = await request("DELETE", `/${reader.id}`, { cookie });
    expect(res.status).toBe(200);
    expect(resendCalls).toEqual([{ method: "DELETE", path: "/contacts/gone%40example.test" }]);

    const left = await db().select().from(subscribers);
    expect(left.map((row) => row.email)).toEqual(["stays@example.test"]);
    const answers = await db().select().from(consents);
    expect(answers.map((row) => row.subscriberId)).toEqual([other.id]);

    const stamps = await db().select().from(erasedEmails);
    expect(stamps).toHaveLength(1);
    expect(JSON.stringify(stamps)).not.toContain("gone@example.test");
    expect(await wasErased(db(), FINGERPRINT_KEY, "Gone@Example.test ")).toBe(true);
    expect(await wasErased(db(), FINGERPRINT_KEY, "stays@example.test")).toBe(false);
  });

  it("logs the erase with the ID and old status, never the address", async () => {
    const reader = await addReader("gone@example.test");
    const cookie = await signIn("owner@example.test", "owner");
    await request("DELETE", `/${reader.id}`, { cookie });
    const entries = await db()
      .select()
      .from(activityEntries)
      .where(eq(activityEntries.action, "subscriber.erased"));
    expect(entries).toHaveLength(1);
    expect(entries[0]?.targetId).toBe(reader.id);
    expect(JSON.parse(entries[0]?.details ?? "{}")).toEqual({ status: "confirmed" });
    expect(JSON.stringify(entries)).not.toContain("example.test");
  });

  it("changes nothing here when Resend fails, so the owner can try again", async () => {
    const reader = await addReader("gone@example.test");
    const other = await addReader("stays@example.test");
    await setReadingInsights(db(), reader.id, true);
    const cookie = await signIn("owner@example.test", "owner");
    resendStatus = 500;
    const res = await request("DELETE", `/${reader.id}`, { cookie });
    expect(res.status).toBe(502);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe("email_failed");
    expect(await db().select().from(subscribers)).toHaveLength(2);
    expect(await db().select().from(consents)).toHaveLength(1);
    expect(await db().select().from(erasedEmails)).toHaveLength(0);

    resendStatus = 200;
    expect((await request("DELETE", `/${reader.id}`, { cookie })).status).toBe(200);
    expect((await db().select().from(subscribers)).map((row) => row.id)).toEqual([other.id]);
  });

  it("counts a contact that Resend no longer has as removed", async () => {
    const reader = await addReader("gone@example.test");
    const cookie = await signIn("owner@example.test", "owner");
    resendStatus = 404;
    expect((await request("DELETE", `/${reader.id}`, { cookie })).status).toBe(200);
    expect(await db().select().from(subscribers)).toHaveLength(0);
  });

  it("does not call Resend for a reader who was never made a contact", async () => {
    const reader = await addReader("new@example.test", { synced: false, status: "pending" });
    const cookie = await signIn("owner@example.test", "owner");
    expect((await request("DELETE", `/${reader.id}`, { cookie })).status).toBe(200);
    expect(resendCalls).toEqual([]);
    expect(await db().select().from(subscribers)).toHaveLength(0);
  });

  it("refuses when the reader is a Resend contact but the key is gone", async () => {
    const reader = await addReader("gone@example.test");
    await env.DB.prepare("DELETE FROM secrets").run();
    const cookie = await signIn("owner@example.test", "owner");
    const res = await request("DELETE", `/${reader.id}`, { cookie });
    expect(res.status).toBe(409);
    expect(await db().select().from(subscribers)).toHaveLength(1);
  });

  it("answers 404 for an ID that does not exist or is not an ID", async () => {
    const cookie = await signIn("owner@example.test", "owner");
    expect((await request("DELETE", "/sub_000000000000000000000000", { cookie })).status).toBe(404);
    expect((await request("DELETE", "/not-an-id", { cookie })).status).toBe(404);
    expect(resendCalls).toEqual([]);
  });

  it("is for the owner only: an editor, a key (even with every scope) and a signed-out call are refused", async () => {
    const reader = await addReader("gone@example.test");
    const editor = await signIn("editor@example.test", "editor");
    const key = await createAgentKey(db(), owner, {
      name: "Reader",
      scopes: ["subscribers:read", "subscribers:count", "send:request"],
    });
    expect((await request("DELETE", `/${reader.id}`, { cookie: editor })).status).toBe(403);
    expect(
      (await request("DELETE", `/${reader.id}`, { authorization: `Bearer ${key.secret}` })).status,
    ).toBe(401);
    expect((await request("DELETE", `/${reader.id}`, {})).status).toBe(401);
    expect(await db().select().from(subscribers)).toHaveLength(1);
    expect(resendCalls).toEqual([]);
  });
});

describe("csvLine", () => {
  it("quotes cells with a comma, a quote or a line break, and doubles the quotes", () => {
    expect(csvLine(["a", "b,c", 'd"e', "f\ng"])).toBe('a,"b,c","d""e","f\ng"\r\n');
  });
});

describe("the service layer, called without the routes", () => {
  const editor = { type: "user", id: "usr_00000000000000000000000b", role: "editor" } as const;
  const key = {
    type: "agent_key",
    id: "key_000000000000000000000001",
    scopes: ["subscribers:read"],
  } as const;

  it("refuses to read a page of the list for anyone but the owner", async () => {
    await addReader("first@example.test");
    for (const actor of [editor, key, { type: "system" } as const]) {
      await expect(exportSubscribersPage(db(), actor, null)).rejects.toMatchObject({
        code: "not_allowed",
      });
    }
    await expect(exportSubscribersPage(db(), owner, null)).resolves.toMatchObject({ rows: 1 });
  });

  it("refuses to erase for anyone but the owner, and does not look the reader up first", async () => {
    const reader = await addReader("gone@example.test");
    const deps = { fingerprintKey: FINGERPRINT_KEY, deleteContact: async () => {} };
    for (const actor of [editor, key, { type: "system" } as const]) {
      await expect(eraseSubscriber(db(), actor, reader.id, deps)).rejects.toMatchObject({
        code: "not_allowed",
      });
      await expect(
        eraseSubscriber(db(), actor, "sub_000000000000000000000000", deps),
      ).rejects.toMatchObject({ code: "not_allowed" });
    }
    expect(await db().select().from(subscribers)).toHaveLength(1);
  });
});
