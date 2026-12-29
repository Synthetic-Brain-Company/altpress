import { env } from "cloudflare:test";
import type { ModelInput, ModelProvider } from "@altpress/agents";
import { createAuth } from "@altpress/auth";
import {
  createAgentKey,
  listDeletedLetters,
  purgeTrash,
  restoreNewsletterDraft,
  TRASH_DAYS,
} from "@altpress/core";
import { activityEntries, createDb, eq, newsletterDrafts, posts, user } from "@altpress/db";
import { createTestOutbox } from "@altpress/email";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { resetDatabase } from "./migrate";

const BASE_URL = "http://localhost:8787";
const AUTH_SECRET = "made-up-test-secret-that-is-long-enough-123456";
const MASTER_KEY = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
const testEnv = { ...env, SITE_URL: BASE_URL, BETTER_AUTH_SECRET: AUTH_SECRET, MASTER_KEY };
const db = () => createDb(env.DB);
const MODEL = "@cf/openai/gpt-oss-20b";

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

let modelText: string;
let modelCalls: ModelInput[];
let modelFails: boolean;

function app() {
  return createApp({
    newsletter: {
      model: (): ModelProvider => ({
        model: MODEL,
        async generate(input) {
          modelCalls.push(input);
          if (modelFails) throw new Error("the model is down");
          return { text: modelText, tokensIn: 1000, tokensOut: 500 };
        },
      }),
    },
  });
}

function call(
  method: "GET" | "POST" | "PATCH" | "DELETE",
  path: string,
  init: { cookie?: string; bearer?: string; body?: unknown; headers?: Record<string, string> } = {},
) {
  const headers: Record<string, string> = { ...init.headers };
  if (init.cookie) headers.cookie = init.cookie;
  if (init.bearer) headers.authorization = `Bearer ${init.bearer}`;
  if (init.body !== undefined) headers["content-type"] = "application/json";
  return app().request(
    `${BASE_URL}/api/v1${path}`,
    {
      method,
      headers,
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    },
    testEnv,
  );
}
const letters = (method: "GET" | "POST" | "DELETE", init = {}, path = "") =>
  call(method, `/newsletter-drafts${path}`, init);

const goodAnswer = JSON.stringify({
  title: "This week: fees and bridges",
  subtitle: "Two stories worth your time",
  intro: "Hello.\n\nHere is what we wrote.",
  items: [
    { n: 1, blurb: "The fee is small and fixed." },
    { n: 2, blurb: "The bridge is open again." },
  ],
  outro: "See you next week.",
  subjects: ["One", "Two", "Three", "Four", "Five"],
  previews: ["Preview one", "Preview two", "Preview three"],
});

let ownerCookie: string;
let editorCookie: string;
let authorCookie: string;
beforeEach(async () => {
  await resetDatabase();
  modelCalls = [];
  modelText = goodAnswer;
  modelFails = false;
  ownerCookie = await signIn("owner@example.com", "owner");
  editorCookie = await signIn("editor@example.com", "editor");
  authorCookie = await signIn("author@example.com", "author");
});

function doc(text: string) {
  return { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] };
}

async function makePost(title: string, text: string) {
  const res = await call("POST", "/posts", {
    cookie: ownerCookie,
    body: { title, content: doc(text) },
  });
  expect(res.status).toBe(201);
  return ((await res.json()) as { id: string }).id;
}

/** Writes one letter and gives its ID and the ID of its draft post. */
async function makeLetter() {
  const source = await makePost("The UPI fee", "The fee is small.");
  const res = await letters("POST", { cookie: ownerCookie, body: { postIds: [source] } });
  expect(res.status).toBe(201);
  const { draft } = (await res.json()) as { draft: { id: string; postId: string } };
  return { id: draft.id, postId: draft.postId, source };
}

const DAY = 86_400_000;
const remove = (id: string, cookie = ownerCookie) => letters("DELETE", { cookie }, `/${id}`);
const restore = (id: string, init: { cookie?: string; bearer?: string } = {}) =>
  letters("POST", { ...init, body: {} }, `/${id}/restore`);

interface TrashItem {
  id: string;
  postId: string;
  title: string;
  createdAt: string;
  deletedAt: string;
  purgeAt: string;
}
const trash = async (cookie = ownerCookie, query = "") =>
  (await (await letters("GET", { cookie }, `/trash${query}`)).json()) as {
    items: TrashItem[];
    nextCursor: string | null;
  };

async function deletedDaysAgo(postId: string, days: number) {
  await db()
    .update(posts)
    .set({ deletedAt: new Date(Date.now() - days * DAY) })
    .where(eq(posts.id, postId));
}

describe("GET /api/v1/newsletter-drafts/trash", () => {
  it("lists a deleted letter with its title, when it was deleted and when it goes for good", async () => {
    const { id, postId } = await makeLetter();
    const live = await makeLetter();
    await remove(id);
    const { items, nextCursor } = await trash();
    expect(nextCursor).toBeNull();
    expect(items.map((item) => item.id)).toEqual([id]);
    expect(items[0]).toMatchObject({ postId, title: "This week: fees and bridges" });
    expect(Date.parse(items[0]?.purgeAt ?? "")).toBe(
      Date.parse(items[0]?.deletedAt ?? "") + TRASH_DAYS * DAY,
    );
    // A letter that is not deleted is not in the trash.
    expect(items.map((item) => item.id)).not.toContain(live.id);
    // The lines are not in the list.
    expect(JSON.stringify(items)).not.toContain("Preview one");
  });

  it("also lists a letter whose post was deleted from the posts list", async () => {
    const { id, postId } = await makeLetter();
    await call("DELETE", `/posts/${postId}`, { cookie: ownerCookie });
    expect((await trash()).items.map((item) => item.id)).toEqual([id]);
  });

  it("lists the most recently deleted first, a page at a time", async () => {
    const made = [await makeLetter(), await makeLetter(), await makeLetter()];
    for (const [index, letter] of made.entries()) {
      await remove(letter.id);
      await deletedDaysAgo(letter.postId, 10 - index);
    }
    const first = await trash(ownerCookie, "?limit=2");
    expect(first.items.map((item) => item.id)).toEqual([made[2]?.id, made[1]?.id]);
    expect(first.nextCursor).not.toBeNull();
    const next = await trash(ownerCookie, `?limit=2&cursor=${first.nextCursor}`);
    expect(next.items.map((item) => item.id)).toEqual([made[0]?.id]);
    expect(next.nextCursor).toBeNull();
  });

  it("no longer lists a letter after the clock removed it for good", async () => {
    const { id, postId } = await makeLetter();
    await remove(id);
    await deletedDaysAgo(postId, 31);
    await purgeTrash(db());
    expect((await trash()).items).toEqual([]);
  });

  it("takes only a person: an editor can, an author, no sign-in and a key cannot", async () => {
    const { id } = await makeLetter();
    await remove(id);
    const key = await createAgentKey(
      db(),
      { type: "user", id: "usr_o", role: "owner" },
      { name: "A key", scopes: ["posts:read", "drafts:write"] },
    );
    expect((await letters("GET", { cookie: authorCookie }, "/trash")).status).toBe(403);
    expect((await letters("GET", {}, "/trash")).status).toBe(401);
    expect((await letters("GET", { bearer: key.secret }, "/trash")).status).toBe(401);
    expect((await trash(editorCookie)).items).toHaveLength(1);
  });
});

describe("POST /api/v1/newsletter-drafts/{id}/restore", () => {
  it("brings the letter and its draft post back", async () => {
    const { id, postId } = await makeLetter();
    await remove(id);
    const res = await restore(id, { cookie: ownerCookie });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ restored: true });
    const back = (await (await letters("GET", { cookie: ownerCookie }, `/${id}`)).json()) as {
      draft: { subjects: string[] };
    };
    expect(back.draft.subjects).toHaveLength(5);
    const [post] = await db().select().from(posts).where(eq(posts.id, postId));
    expect(post?.deletedAt).toBeNull();
    expect(post?.status).toBe("draft");
    expect((await trash()).items).toEqual([]);
  });

  it("answers 404 for a letter that is not in the trash, also on a second restore", async () => {
    const { id } = await makeLetter();
    expect((await restore(id, { cookie: ownerCookie })).status).toBe(404);
    expect((await restore("ndr_doesNotExist", { cookie: ownerCookie })).status).toBe(404);
    await remove(id);
    expect((await restore(id, { cookie: ownerCookie })).status).toBe(200);
    expect((await restore(id, { cookie: ownerCookie })).status).toBe(404);
  });

  it("restores only the letter asked for", async () => {
    const one = await makeLetter();
    const two = await makeLetter();
    await remove(one.id);
    await remove(two.id);
    await restore(one.id, { cookie: ownerCookie });
    expect((await trash()).items.map((item) => item.id)).toEqual([two.id]);
    const [post] = await db().select().from(posts).where(eq(posts.id, two.postId));
    expect(post?.deletedAt).not.toBeNull();
  });

  it("lets an editor restore, and refuses an author, no sign-in and an agent key", async () => {
    const { id } = await makeLetter();
    await remove(id);
    const key = await createAgentKey(
      db(),
      { type: "user", id: "usr_o", role: "owner" },
      { name: "A key", scopes: ["posts:read", "drafts:write"] },
    );
    expect((await restore(id, { cookie: authorCookie })).status).toBe(403);
    expect((await restore(id)).status).toBe(401);
    expect((await restore(id, { bearer: key.secret })).status).toBe(401);
    expect((await trash()).items).toHaveLength(1);
    expect((await restore(id, { cookie: editorCookie })).status).toBe(200);
  });

  it("refuses a key and the system in the service layer too", async () => {
    const { id } = await makeLetter();
    await remove(id);
    const key = { type: "agent_key", id: "key_x", scopes: ["posts:read", "drafts:write"] } as const;
    await expect(restoreNewsletterDraft(db(), key, id)).rejects.toMatchObject({
      code: "not_allowed",
    });
    await expect(restoreNewsletterDraft(db(), { type: "system" }, id)).rejects.toMatchObject({
      code: "not_allowed",
    });
    await expect(listDeletedLetters(db(), key)).rejects.toMatchObject({ code: "not_allowed" });
    expect((await trash()).items).toHaveLength(1);
    expect(await db().select().from(newsletterDrafts)).toHaveLength(1);
  });

  it("writes the restore to the activity log without the lines", async () => {
    const { id, postId } = await makeLetter();
    await remove(id);
    await restore(id, { cookie: ownerCookie });
    const rows = await db().select().from(activityEntries);
    const entry = rows.find((row) => row.action === "newsletter.draft_restored");
    expect(entry?.targetId).toBe(postId);
    expect(JSON.parse(entry?.details ?? "{}")).toMatchObject({ draftId: id });
    expect(rows.some((row) => row.action === "post.restored" && row.targetId === postId)).toBe(
      true,
    );
    expect(JSON.stringify(entry)).not.toContain("Preview one");
  });
});
