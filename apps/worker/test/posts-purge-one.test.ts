import { env } from "cloudflare:test";
import { createAuth } from "@altpress/auth";
import { type Actor, createAgentKey, deletePostForGood } from "@altpress/core";
import { activityEntries, createDb, newsletterDrafts, posts, postTags, user } from "@altpress/db";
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

const purge = (id: string, cookie?: string, bearer?: string) =>
  call(`/posts/${id}/purge`, { cookie, bearer, method: "POST" });
const remove = (id: string, cookie: string) => call(`/posts/${id}`, { cookie, method: "DELETE" });
const allPosts = async () => (await db().select({ id: posts.id }).from(posts)).map((r) => r.id);

describe("POST /api/v1/posts/{id}/purge", () => {
  it("deletes one post in the trash for good, and leaves the others", async () => {
    const cookie = await signIn("owner@example.com", "owner");
    const a = await newDraft(cookie, "A");
    const b = await newDraft(cookie, "B");
    const live = await newDraft(cookie, "Live");
    await remove(a, cookie);
    await remove(b, cookie);
    const res = await purge(a, cookie);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ removed: true });
    expect((await allPosts()).sort()).toEqual([b, live].sort());
  });

  it("removes its tags and a letter's record with it", async () => {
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
    await purge(tagged, cookie);
    expect(await db().select().from(postTags)).toEqual([]);
    await purge(lettered, cookie);
    expect(await db().select().from(newsletterDrafts)).toEqual([]);
  });

  it("never removes a post that is not in the trash", async () => {
    const cookie = await signIn("owner@example.com", "owner");
    const live = await newDraft(cookie, "Live");
    expect((await purge(live, cookie)).status).toBe(404);
    expect(await allPosts()).toEqual([live]);
  });

  it("answers 404 when it is gone, so a second press is safe", async () => {
    const cookie = await signIn("owner@example.com", "owner");
    const id = await newDraft(cookie);
    await remove(id, cookie);
    expect((await purge(id, cookie)).status).toBe(200);
    expect((await purge(id, cookie)).status).toBe(404);
  });

  it("writes an entry with the person who did it and the status", async () => {
    const ownerCookie = await signIn("owner@example.com", "owner");
    const editorCookie = await signIn("editor@example.com", "editor");
    const id = await newDraft(ownerCookie);
    await remove(id, ownerCookie);
    await purge(id, editorCookie);
    const entries = (await db().select().from(activityEntries)).filter(
      (entry) => entry.action === "post.removed",
    );
    expect(entries).toHaveLength(1);
    expect(entries[0]?.actorType).toBe("user");
    expect(entries[0]?.targetId).toBe(id);
    expect(JSON.parse(entries[0]?.details ?? "{}")).toEqual({ status: "draft" });
  });

  it("lets an editor do it, and turns an author and a key away", async () => {
    const ownerCookie = await signIn("owner@example.com", "owner");
    const editorCookie = await signIn("editor@example.com", "editor");
    const authorCookie = await signIn("author@example.com", "author");
    const id = await newDraft(ownerCookie);
    await remove(id, ownerCookie);
    const key = await createAgentKey(db(), owner, {
      name: "A key",
      scopes: ["posts:read", "drafts:write"],
    });
    expect((await purge(id, authorCookie)).status).toBe(403);
    expect((await purge(id)).status).toBe(401);
    expect((await purge(id, undefined, key.secret)).status).toBe(403);
    expect(await allPosts()).toEqual([id]);
    expect((await purge(id, editorCookie)).status).toBe(200);
    expect(await allPosts()).toEqual([]);
  });
});

describe("deletePostForGood in core", () => {
  it("refuses a key, the system and an author, and works for a person", async () => {
    const cookie = await signIn("owner@example.com", "owner");
    const id = await newDraft(cookie);
    await remove(id, cookie);
    await expect(
      deletePostForGood(db(), { type: "agent_key", id: "key_1", scopes: ["posts:read"] }, id),
    ).rejects.toMatchObject({ code: "not_allowed" });
    await expect(deletePostForGood(db(), { type: "system" }, id)).rejects.toMatchObject({
      code: "not_allowed",
    });
    await expect(
      deletePostForGood(
        db(),
        { type: "user", id: "usr_00000000000000000000000b", role: "author" },
        id,
      ),
    ).rejects.toMatchObject({ code: "not_allowed" });
    await deletePostForGood(db(), owner, id);
    await expect(deletePostForGood(db(), owner, id)).rejects.toMatchObject({ code: "not_found" });
  });
});
