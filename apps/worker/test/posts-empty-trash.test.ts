import { env } from "cloudflare:test";
import { createAuth } from "@altpress/auth";
import { type Actor, createAgentKey, emptyTrash } from "@altpress/core";
import {
  activityEntries,
  createDb,
  newsletterDrafts,
  posts,
  postTags,
  tags,
  user,
} from "@altpress/db";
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

async function signIn(email: string, role: "owner" | "editor" | "author") {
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

async function newDraft(cookie: string, title = "A draft", tags: string[] = []) {
  const response = await call("/posts", { cookie, method: "POST", body: { title, tags } });
  return ((await response.json()) as { id: string }).id;
}

beforeEach(resetDatabase);

const empty = (cookie?: string, bearer?: string) =>
  call("/posts/trash/empty", { cookie, bearer, method: "POST" });
const remove = (id: string, cookie: string) => call(`/posts/${id}`, { cookie, method: "DELETE" });
const allPosts = async () => (await db().select({ id: posts.id }).from(posts)).map((r) => r.id);

describe("POST /api/v1/posts/trash/empty", () => {
  it("removes every post in the trash at once, and says how many", async () => {
    const cookie = await signIn("owner@example.com", "owner");
    const a = await newDraft(cookie, "A");
    const b = await newDraft(cookie, "B");
    await remove(a, cookie);
    await remove(b, cookie);
    const res = await empty(cookie);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ removed: 2, more: false });
    expect(await allPosts()).toEqual([]);
    const list = (await (await call("/posts/trash", { cookie })).json()) as { data: unknown[] };
    expect(list.data).toEqual([]);
  });

  it("keeps a post that is not deleted, and does not need the 30 days", async () => {
    const cookie = await signIn("owner@example.com", "owner");
    const gone = await newDraft(cookie, "Gone");
    const kept = await newDraft(cookie, "Kept");
    await remove(gone, cookie);
    expect(await (await empty(cookie)).json()).toEqual({ removed: 1, more: false });
    expect(await allPosts()).toEqual([kept]);
  });

  it("removes the tags of the post with it, and the letter record of a letter's draft post", async () => {
    const cookie = await signIn("owner@example.com", "owner");
    const tagged = await newDraft(cookie, "Tagged", ["fees"]);
    const lettered = await newDraft(cookie, "A letter");
    await db().insert(newsletterDrafts).values({
      id: "ndr_000000000000000000000001",
      postId: lettered,
      runId: "run_x",
      subjectsJson: "[]",
      previewsJson: "[]",
      sourcePostIdsJson: "[]",
      createdById: "usr_o",
    });
    await remove(tagged, cookie);
    await remove(lettered, cookie);
    expect((await db().select().from(postTags)).length).toBeGreaterThan(0);
    await empty(cookie);
    expect(await db().select().from(postTags)).toEqual([]);
    expect(await db().select().from(newsletterDrafts)).toEqual([]);
    // The tag itself stays: it may be on other posts, and the clock leaves it too.
    expect((await db().select().from(tags)).length).toBeGreaterThan(0);
  });

  it("removes a post that was live, and the site stops showing it", async () => {
    const cookie = await signIn("owner@example.com", "owner");
    const id = await newDraft(cookie, "Live one");
    const published = await call(`/posts/${id}/publish`, { cookie, method: "POST", body: {} });
    expect(published.status).toBe(200);
    await remove(id, cookie);
    expect(await (await empty(cookie)).json()).toEqual({ removed: 1, more: false });
    expect((await call(`/posts/${id}`, { cookie })).status).toBe(404);
  });

  it("answers 0 when the trash is empty, and a second press is safe", async () => {
    const cookie = await signIn("owner@example.com", "owner");
    const id = await newDraft(cookie);
    await remove(id, cookie);
    expect(await (await empty(cookie)).json()).toEqual({ removed: 1, more: false });
    expect(await (await empty(cookie)).json()).toEqual({ removed: 0, more: false });
  });

  it("writes one entry for each post removed, with the person who did it", async () => {
    const ownerCookie = await signIn("owner@example.com", "owner");
    const editorCookie = await signIn("editor@example.com", "editor");
    const a = await newDraft(ownerCookie, "A");
    const b = await newDraft(ownerCookie, "B");
    await remove(a, ownerCookie);
    await remove(b, ownerCookie);
    await empty(editorCookie);
    const entries = (await db().select().from(activityEntries)).filter(
      (entry) => entry.action === "post.emptied",
    );
    expect(entries.map((entry) => entry.targetId).sort()).toEqual([a, b].sort());
    for (const entry of entries) expect(entry.actorType).toBe("user");
    expect(JSON.parse(entries[0]?.details ?? "{}")).toEqual({ status: "draft" });
  });

  it("lets an editor do it, and turns an author, a key and a visitor away", async () => {
    const ownerCookie = await signIn("owner@example.com", "owner");
    const editorCookie = await signIn("editor@example.com", "editor");
    const authorCookie = await signIn("author@example.com", "author");
    const id = await newDraft(ownerCookie);
    await remove(id, ownerCookie);
    const key = await createAgentKey(db(), owner, {
      name: "A key",
      scopes: ["posts:read", "drafts:write"],
    });
    expect((await empty(authorCookie)).status).toBe(403);
    expect((await empty()).status).toBe(401);
    expect((await empty(undefined, key.secret)).status).toBe(403);
    expect(await allPosts()).toEqual([id]);
    expect((await empty(editorCookie)).status).toBe(200);
    expect(await allPosts()).toEqual([]);
  });

  it("stops at 100 and says there is more, then a second press finishes", async () => {
    const now = new Date();
    const ids = Array.from({ length: 102 }, (_, index) => `pst_${String(index).padStart(24, "0")}`);
    for (let at = 0; at < ids.length; at += 5) {
      await db()
        .insert(posts)
        .values(
          ids.slice(at, at + 5).map((id, index) => ({
            id,
            title: `Post ${at + index}`,
            slug: `post-${at + index}`,
            content: "{}",
            status: "draft" as const,
            createdByType: "user" as const,
            createdById: "usr_o",
            deletedAt: new Date(now.getTime() - (at + index) * 1000),
            createdAt: now,
            updatedAt: now,
          })),
        );
    }
    const cookie = await signIn("owner@example.com", "owner");
    expect(await (await empty(cookie)).json()).toEqual({ removed: 100, more: true });
    expect(await (await empty(cookie)).json()).toEqual({ removed: 2, more: false });
  });
});

describe("emptyTrash in core", () => {
  it("refuses a key, the system and an author, and works for a person", async () => {
    const cookie = await signIn("owner@example.com", "owner");
    await remove(await newDraft(cookie), cookie);
    await expect(
      emptyTrash(db(), { type: "agent_key", id: "key_1", scopes: ["posts:read"] }),
    ).rejects.toMatchObject({ code: "not_allowed" });
    await expect(emptyTrash(db(), { type: "system" })).rejects.toMatchObject({
      code: "not_allowed",
    });
    await expect(
      emptyTrash(db(), { type: "user", id: "usr_00000000000000000000000b", role: "author" }),
    ).rejects.toMatchObject({ code: "not_allowed" });
    expect(await emptyTrash(db(), owner)).toEqual({ removed: 1, more: false });
  });
});
