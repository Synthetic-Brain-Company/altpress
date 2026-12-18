import { env } from "cloudflare:test";
import { createAuth } from "@altpress/auth";
import { type Actor, createAgentKey, listMedia } from "@altpress/core";
import { createDb, media, user } from "@altpress/db";
import { createTestOutbox } from "@altpress/email";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { resetDatabase } from "./migrate";

const BASE_URL = "http://localhost:8787";
const AUTH_SECRET = "made-up-test-secret-that-is-long-enough-123456";
const MASTER_KEY = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
const testEnv = { ...env, SITE_URL: BASE_URL, BETTER_AUTH_SECRET: AUTH_SECRET, MASTER_KEY };
const db = () => createDb(env.DB);
const owner: Actor = { type: "user", id: "usr_00000000000000000000000a", role: "owner" };

async function signIn(email: string, role: "owner" | "editor" | "author" | "reader") {
  await db().insert(user).values({ name: "Example Person", email, emailVerified: true, role });
  const outbox = createTestOutbox({ ENV: "test" });
  const auth = createAuth({ db: db(), email: outbox, secret: AUTH_SECRET, baseURL: BASE_URL });
  const headers = new Headers({ origin: BASE_URL, host: "localhost:8787" });
  await auth.api.signInMagicLink({ body: { email }, headers });
  const url = outbox.messages.at(-1)?.text.match(/https?:\/\/\S+/)?.[0] ?? "";
  const token = new URL(url || BASE_URL).searchParams.get("token") ?? "";
  const response = await auth.api.magicLinkVerify({ query: { token }, headers, asResponse: true });
  const cookie = response.headers
    .getSetCookie()
    .map((line) => line.split(";")[0])
    .filter((pair) => pair?.includes("session_token"))
    .join("; ");
  expect(cookie).not.toBe("");
  return cookie;
}

function call(
  path: string,
  init: { cookie?: string; bearer?: string; method?: string; body?: unknown } = {},
) {
  const headers: Record<string, string> = {};
  if (init.cookie) headers.cookie = init.cookie;
  if (init.bearer) headers.authorization = `Bearer ${init.bearer}`;
  const method = init.method ?? "GET";
  const hasBody = method !== "GET" && method !== "DELETE";
  if (hasBody) headers["content-type"] = "application/json";
  return createApp().request(
    `${BASE_URL}/api/v1${path}`,
    { method, headers, body: hasBody ? JSON.stringify(init.body ?? {}) : undefined },
    testEnv,
  );
}

type Item = {
  id: string;
  url: string;
  filename: string;
  contentType: string;
  size: number;
  width: number;
  height: number;
  createdAt: string;
};
type Page = { data: Item[]; nextCursor: string | null };

/** Saves a picture row at a set time. The list reads rows only, so no file is needed. */
async function addPicture(name: string, minutesAgo: number, type = "image/png") {
  const id = `med_${name.padEnd(24, "0").slice(0, 24)}`;
  await db()
    .insert(media)
    .values({
      id,
      filename: `${name}.png`,
      contentType: type,
      byteSize: 1234,
      width: 40,
      height: 30,
      createdByType: "user",
      createdById: owner.type === "user" ? owner.id : "",
      createdAt: new Date(Date.now() - minutesAgo * 60_000),
    });
  return id;
}

beforeEach(resetDatabase);

describe("GET /api/v1/media", () => {
  it("lists pictures, newest first, with the fields a picker needs", async () => {
    const cookie = await signIn("owner@example.com", "owner");
    const old = await addPicture("old", 30);
    const fresh = await addPicture("fresh", 1);
    const response = await call("/media", { cookie });
    expect(response.status).toBe(200);
    const body = (await response.json()) as Page;
    expect(body.data.map((item) => item.id)).toEqual([fresh, old]);
    expect(body.data[0]).toMatchObject({
      url: `/media/${fresh}`,
      filename: "fresh.png",
      contentType: "image/png",
      size: 1234,
      width: 40,
      height: 30,
    });
    expect(new Date(body.data[0]?.createdAt ?? "").getTime()).toBeGreaterThan(0);
    expect(body.nextCursor).toBeNull();
  });

  it("is empty when nothing was uploaded", async () => {
    const cookie = await signIn("owner@example.com", "owner");
    const body = (await (await call("/media", { cookie })).json()) as Page;
    expect(body).toEqual({ data: [], nextCursor: null });
  });

  it("pages with a cursor and refuses a bad cursor or limit", async () => {
    const cookie = await signIn("owner@example.com", "owner");
    const ids = [await addPicture("a", 3), await addPicture("b", 2), await addPicture("c", 1)];
    const one = (await (await call("/media?limit=2", { cookie })).json()) as Page;
    expect(one.data.map((item) => item.id)).toEqual([ids[2], ids[1]]);
    expect(one.nextCursor).not.toBeNull();
    const two = (await (
      await call(`/media?limit=2&cursor=${one.nextCursor}`, { cookie })
    ).json()) as Page;
    expect(two.data.map((item) => item.id)).toEqual([ids[0]]);
    expect(two.nextCursor).toBeNull();
    expect((await call("/media?cursor=nonsense", { cookie })).status).toBe(400);
    expect((await call("/media?limit=0", { cookie })).status).toBe(400);
    expect((await call("/media?limit=101", { cookie })).status).toBe(400);
  });

  it("has no next page when the last page is exactly full", async () => {
    const cookie = await signIn("owner@example.com", "owner");
    await addPicture("a", 2);
    await addPicture("b", 1);
    const body = (await (await call("/media?limit=2", { cookie })).json()) as Page;
    expect(body.data).toHaveLength(2);
    expect(body.nextCursor).toBeNull();
  });

  it("gives 24 pictures a page by default and never more than 100", async () => {
    for (let start = 0; start < 105; start += 10) {
      await db()
        .insert(media)
        .values(
          Array.from({ length: Math.min(10, 105 - start) }, (_, index) => ({
            id: `med_${String(start + index).padStart(24, "0")}`,
            filename: "p.png",
            contentType: "image/png",
            byteSize: 10,
            width: 1,
            height: 1,
            createdByType: "user" as const,
            createdById: "usr_x",
          })),
        );
    }
    const first = await listMedia(db(), owner);
    expect(first.items).toHaveLength(24);
    expect(first.nextCursor).not.toBeNull();
    const huge = await listMedia(db(), owner, { limit: 5000 });
    expect(huge.items).toHaveLength(100);
    expect(huge.nextCursor).not.toBeNull();
    const none = await listMedia(db(), owner, { limit: -3 });
    expect(none.items).toHaveLength(1);
  });

  it("keeps pictures with the same time in a steady order across pages", async () => {
    const cookie = await signIn("owner@example.com", "owner");
    const at = new Date(Date.now() - 60_000);
    const ids: string[] = [];
    for (const name of ["x1", "x2", "x3", "x4", "x5"]) {
      const id = await addPicture(name, 0);
      await db().update(media).set({ createdAt: at });
      ids.push(id);
    }
    const seen: string[] = [];
    let cursor = "";
    for (let page = 0; page < 5; page += 1) {
      const body = (await (
        await call(`/media?limit=2${cursor ? `&cursor=${cursor}` : ""}`, { cookie })
      ).json()) as Page;
      seen.push(...body.data.map((item) => item.id));
      if (!body.nextCursor) break;
      cursor = body.nextCursor;
    }
    expect([...seen].sort()).toEqual([...ids].sort());
    expect(new Set(seen).size).toBe(5);
  });

  it("never lists a row whose type is not a picture type", async () => {
    const cookie = await signIn("owner@example.com", "owner");
    await addPicture("odd", 5, "text/html");
    const good = await addPicture("good", 6);
    const body = (await (await call("/media", { cookie })).json()) as Page;
    expect(body.data.map((item) => item.id)).toEqual([good]);
  });

  it("is open to staff and to a key with media:write, and to nobody else", async () => {
    await addPicture("one", 1);
    for (const role of ["owner", "editor", "author"] as const) {
      const cookie = await signIn(`${role}@example.com`, role);
      expect((await call("/media", { cookie })).status, role).toBe(200);
    }
    const reader = await signIn("reader@example.com", "reader");
    expect((await call("/media", { cookie: reader })).status).toBe(403);
    expect((await call("/media")).status).toBe(401);
    const allowed = await createAgentKey(db(), owner, { name: "Pics", scopes: ["media:write"] });
    expect((await call("/media", { bearer: allowed.secret })).status).toBe(200);
    const other = await createAgentKey(db(), owner, {
      name: "Reader",
      scopes: ["posts:read", "drafts:write"],
    });
    expect((await call("/media", { bearer: other.secret })).status).toBe(403);
  });
});
