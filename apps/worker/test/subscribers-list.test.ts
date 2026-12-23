import { env } from "cloudflare:test";
import { createAuth } from "@altpress/auth";
import { createAgentKey, listSubscribers } from "@altpress/core";
import { createDb, subscribers, user } from "@altpress/db";
import { createTestOutbox } from "@altpress/email";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { resetDatabase } from "./migrate";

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

const get = (path: string, headers: Record<string, string>) =>
  app.request(`${BASE_URL}/api/v1/subscribers${path}`, { headers }, testEnv);

/** Adds readers one second apart, so the order is the order of the numbers. */
async function addReaders(status: string, count: number, prefix = status) {
  const start = Date.now() - 1_000_000;
  for (let i = 0; i < count; i += 1) {
    await db()
      .insert(subscribers)
      .values({
        email: `${prefix}${i}@example.test`,
        status: status as "confirmed",
        requestedAt: new Date(start + i * 1000),
        confirmedAt: status === "confirmed" ? new Date(start + i * 1000 + 500) : null,
        createdAt: new Date(start + i * 1000),
      });
  }
}

beforeEach(async () => {
  await resetDatabase();
});

describe("GET /api/v1/subscribers", () => {
  it("lists confirmed readers by default, newest first, without a token or an IP", async () => {
    await addReaders("confirmed", 3);
    await addReaders("pending", 2);
    const cookie = await signIn("owner@example.test", "owner");
    const res = await get("", { cookie });
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = (await res.json()) as { data: Record<string, unknown>[]; nextCursor: null };
    expect(body.data.map((row) => row.email)).toEqual([
      "confirmed2@example.test",
      "confirmed1@example.test",
      "confirmed0@example.test",
    ]);
    expect(Object.keys(body.data[0] ?? {}).sort()).toEqual(
      ["confirmedAt", "email", "id", "joinedAt", "readingInsights", "source", "status"].sort(),
    );
    expect(body.data[0]).toMatchObject({ readingInsights: false });
    expect(body.data[0]?.status).toBe("confirmed");
    expect(body.nextCursor).toBeNull();
  });

  it("shows only the readers with the asked status", async () => {
    await addReaders("confirmed", 1);
    await addReaders("pending", 2);
    await addReaders("bounced", 1);
    const cookie = await signIn("owner@example.test", "owner");
    const res = await get("?status=pending", { cookie });
    const body = (await res.json()) as { data: { email: string; confirmedAt: null }[] };
    expect(body.data.map((row) => row.email)).toEqual([
      "pending1@example.test",
      "pending0@example.test",
    ]);
    expect(body.data[0]?.confirmedAt).toBeNull();
  });

  it("pages with a cursor, once through the list, with no repeats", async () => {
    await addReaders("confirmed", 5);
    const cookie = await signIn("owner@example.test", "owner");
    const seen: string[] = [];
    let cursor: string | null = null;
    let pages = 0;
    do {
      const res: Response = await get(`?limit=2${cursor ? `&cursor=${cursor}` : ""}`, { cookie });
      const body = (await res.json()) as { data: { email: string }[]; nextCursor: string | null };
      seen.push(...body.data.map((row) => row.email));
      cursor = body.nextCursor;
      pages += 1;
    } while (cursor);
    expect(pages).toBe(3);
    expect(seen).toEqual([4, 3, 2, 1, 0].map((n) => `confirmed${n}@example.test`));
  });

  it("refuses a status we do not know, a bad limit and a bad cursor", async () => {
    const cookie = await signIn("owner@example.test", "owner");
    const status = await get("?status=everyone", { cookie });
    expect(status.status).toBe(400);
    expect(((await status.json()) as { error: { field: string } }).error.field).toBe("status");
    expect((await get("?limit=0", { cookie })).status).toBe(400);
    expect((await get("?limit=101", { cookie })).status).toBe(400);
    const cursor = await get("?cursor=not-a-cursor", { cookie });
    expect(cursor.status).toBe(400);
    expect(((await cursor.json()) as { error: { field: string } }).error.field).toBe("cursor");
  });

  it("lets an editor read, and keeps an author out", async () => {
    await addReaders("confirmed", 1);
    const editor = await signIn("editor@example.test", "editor");
    expect((await get("", { cookie: editor })).status).toBe(200);
    const author = await signIn("author@example.test", "author");
    expect((await get("", { cookie: author })).status).toBe(403);
    expect((await get("/count", { cookie: author })).status).toBe(403);
  });

  it("answers 401 with no sign-in", async () => {
    await addReaders("confirmed", 1);
    expect((await get("", {})).status).toBe(401);
    expect((await get("/count", {})).status).toBe(401);
  });

  it("lets a key with subscribers:read list, and refuses a key without it", async () => {
    await addReaders("confirmed", 1);
    const reader = await createAgentKey(db(), owner, {
      name: "Reader",
      scopes: ["subscribers:read"],
    });
    const other = await createAgentKey(db(), owner, { name: "Other", scopes: ["posts:read"] });
    const counter = await createAgentKey(db(), owner, {
      name: "Counter",
      scopes: ["subscribers:count"],
    });
    const allowed = await get("", { authorization: `Bearer ${reader.secret}` });
    expect(allowed.status).toBe(200);
    expect(((await allowed.json()) as { data: unknown[] }).data).toHaveLength(1);
    expect((await get("", { authorization: `Bearer ${other.secret}` })).status).toBe(403);
    expect((await get("", { authorization: `Bearer ${counter.secret}` })).status).toBe(403);
  });
});

describe("the service layer, which has the last word", () => {
  it("keeps the page size between 1 and 100, whatever the caller asks", async () => {
    await addReaders("confirmed", 101);
    expect((await listSubscribers(db(), owner, { limit: 0 })).items).toHaveLength(1);
    expect((await listSubscribers(db(), owner, { limit: 500 })).items).toHaveLength(100);
  });

  it("refuses a status we do not know", async () => {
    const asked = listSubscribers(db(), owner, { status: "everyone" as "pending" });
    await expect(asked).rejects.toMatchObject({ code: "invalid_input", field: "status" });
  });
});

describe("keys on the count and on writes", () => {
  it("lets a key with subscribers:read count, and refuses one without it", async () => {
    const reader = await createAgentKey(db(), owner, {
      name: "Reader",
      scopes: ["subscribers:read"],
    });
    const other = await createAgentKey(db(), owner, { name: "Other", scopes: ["posts:read"] });
    expect((await get("/count", { authorization: `Bearer ${reader.secret}` })).status).toBe(200);
    expect((await get("/count", { authorization: `Bearer ${other.secret}` })).status).toBe(403);
  });

  it("answers a key that tries to write with 401, as for no sign-in", async () => {
    const reader = await createAgentKey(db(), owner, {
      name: "Reader",
      scopes: ["subscribers:read"],
    });
    const res = await app.request(
      `${BASE_URL}/api/v1/subscribers`,
      {
        method: "POST",
        headers: { authorization: `Bearer ${reader.secret}`, "content-type": "application/json" },
        body: "{}",
      },
      testEnv,
    );
    expect(res.status).toBe(401);
  });
});

describe("GET /api/v1/subscribers/count", () => {
  it("counts every status, with zero for the empty ones", async () => {
    await addReaders("confirmed", 3);
    await addReaders("pending", 2);
    await addReaders("complained", 1);
    const cookie = await signIn("owner@example.test", "owner");
    const res = await get("/count", { cookie });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      total: 6,
      byStatus: { pending: 2, confirmed: 3, unsubscribed: 0, bounced: 0, complained: 1 },
    });
  });

  it("is all zero on a new site", async () => {
    const cookie = await signIn("owner@example.test", "owner");
    expect(await (await get("/count", { cookie })).json()).toEqual({
      total: 0,
      byStatus: { pending: 0, confirmed: 0, unsubscribed: 0, bounced: 0, complained: 0 },
    });
  });
});
