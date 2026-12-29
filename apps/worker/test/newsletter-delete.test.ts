import { env } from "cloudflare:test";
import type { ModelInput, ModelProvider } from "@altpress/agents";
import { createAuth } from "@altpress/auth";
import { createAgentKey, deleteNewsletterDraft } from "@altpress/core";
import { activityEntries, createDb, eq, issues, newsletterDrafts, posts, user } from "@altpress/db";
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

const remove = (id: string, init: { cookie?: string; bearer?: string } = {}) =>
  letters("DELETE", init, `/${id}`);

describe("DELETE /api/v1/newsletter-drafts/{id}", () => {
  it("deletes the letter and sends its draft post to the trash", async () => {
    const { id, postId, source } = await makeLetter();
    const res = await remove(id, { cookie: ownerCookie });
    expect(res.status).toBe(204);
    // The record is kept, hidden, while its post is in the trash (D-123).
    expect(await db().select().from(newsletterDrafts)).toHaveLength(1);
    expect((await letters("GET", { cookie: ownerCookie }, `/${id}`)).status).toBe(404);
    // The post is hidden at once and sits in the trash, where it can be restored.
    expect((await call("GET", `/posts/${postId}`, { cookie: ownerCookie })).status).toBe(404);
    const trash = (await (await call("GET", "/posts/trash", { cookie: ownerCookie })).json()) as {
      data: { id: string }[];
    };
    expect(trash.data.map((post) => post.id)).toEqual([postId]);
    // The post the letter was written from is not touched.
    expect((await call("GET", `/posts/${source}`, { cookie: ownerCookie })).status).toBe(200);
  });

  it("brings the letter back, with its lines, when the draft post is restored", async () => {
    const { id, postId } = await makeLetter();
    await remove(id, { cookie: ownerCookie });
    const restored = await call("POST", `/posts/${postId}/restore`, {
      cookie: ownerCookie,
      body: {},
    });
    expect(restored.status).toBe(200);
    const back = (await (await letters("GET", { cookie: ownerCookie }, `/${id}`)).json()) as {
      draft: { id: string; subjects: string[]; previews: string[] };
    };
    expect(back.draft.id).toBe(id);
    expect(back.draft.subjects).toEqual(["One", "Two", "Three", "Four", "Five"]);
    expect(back.draft.previews).toEqual(["Preview one", "Preview two", "Preview three"]);
    const list = (await (await letters("GET", { cookie: ownerCookie })).json()) as {
      items: { id: string }[];
    };
    expect(list.items.map((item) => item.id)).toEqual([id]);
  });

  it("leaves other letters and their posts alone", async () => {
    const first = await makeLetter();
    const second = await makeLetter();
    await remove(first.id, { cookie: ownerCookie });
    const list = (await (await letters("GET", { cookie: ownerCookie })).json()) as {
      items: { id: string }[];
    };
    expect(list.items.map((item) => item.id)).toEqual([second.id]);
    expect((await call("GET", `/posts/${second.postId}`, { cookie: ownerCookie })).status).toBe(
      200,
    );
  });

  it("refuses a letter whose post is live or scheduled, and changes nothing", async () => {
    const { id, postId } = await makeLetter();
    for (const status of ["published", "scheduled"] as const) {
      await db().update(posts).set({ status }).where(eq(posts.id, postId));
      const res = await remove(id, { cookie: ownerCookie });
      expect(res.status, status).toBe(409);
      expect(await res.json()).toMatchObject({ error: { code: "conflict" } });
    }
    expect(await db().select().from(newsletterDrafts)).toHaveLength(1);
    const [post] = await db().select().from(posts).where(eq(posts.id, postId));
    expect(post?.deletedAt).toBeNull();
  });

  it("refuses a letter that was sent, even if its post is a draft again", async () => {
    const { id, postId } = await makeLetter();
    await db()
      .insert(issues)
      .values({ postId, requestedByType: "user", requestedById: "usr_00000000000000000000000a" });
    const res = await remove(id, { cookie: ownerCookie });
    expect(res.status).toBe(409);
    expect(await db().select().from(newsletterDrafts)).toHaveLength(1);
    const [post] = await db().select().from(posts).where(eq(posts.id, postId));
    expect(post?.deletedAt).toBeNull();
  });

  it("hides the letter when its post is deleted from the posts list, and brings it back on restore", async () => {
    const { id, postId } = await makeLetter();
    expect((await call("DELETE", `/posts/${postId}`, { cookie: ownerCookie })).status).toBe(204);
    expect((await letters("GET", { cookie: ownerCookie }, `/${id}`)).status).toBe(404);
    expect((await remove(id, { cookie: ownerCookie })).status).toBe(404);
    await call("POST", `/posts/${postId}/restore`, { cookie: ownerCookie, body: {} });
    expect((await letters("GET", { cookie: ownerCookie }, `/${id}`)).status).toBe(200);
  });

  it("answers 404 for a letter that is not there, also on a second delete", async () => {
    const { id } = await makeLetter();
    expect((await remove("ndr_doesNotExist", { cookie: ownerCookie })).status).toBe(404);
    expect((await remove(id, { cookie: ownerCookie })).status).toBe(204);
    expect((await remove(id, { cookie: ownerCookie })).status).toBe(404);
  });

  it("lets an editor delete, and refuses an author, no sign-in and an agent key", async () => {
    const { id } = await makeLetter();
    const key = await createAgentKey(
      db(),
      { type: "user", id: "usr_o", role: "owner" },
      { name: "A key", scopes: ["posts:read", "drafts:write"] },
    );
    expect((await remove(id, { cookie: authorCookie })).status).toBe(403);
    expect((await remove(id, {})).status).toBe(401);
    expect((await remove(id, { bearer: key.secret })).status).toBe(401);
    expect((await letters("GET", { cookie: ownerCookie }, `/${id}`)).status).toBe(200);
    expect((await remove(id, { cookie: editorCookie })).status).toBe(204);
    expect((await letters("GET", { cookie: ownerCookie }, `/${id}`)).status).toBe(404);
  });

  it("refuses a key and the system in the service layer too, whatever route calls it", async () => {
    const { id } = await makeLetter();
    await expect(
      deleteNewsletterDraft(
        db(),
        { type: "agent_key", id: "key_made_up", scopes: ["posts:read", "drafts:write"] },
        id,
      ),
    ).rejects.toMatchObject({ code: "not_allowed" });
    await expect(deleteNewsletterDraft(db(), { type: "system" }, id)).rejects.toMatchObject({
      code: "not_allowed",
    });
    expect(await db().select().from(newsletterDrafts)).toHaveLength(1);
  });

  it("writes the letter delete and the post delete to the activity log, without the lines", async () => {
    const { id, postId } = await makeLetter();
    await remove(id, { cookie: ownerCookie });
    const rows = await db().select().from(activityEntries);
    const letter = rows.find((row) => row.action === "newsletter.draft_deleted");
    expect(letter?.targetId).toBe(postId);
    expect(JSON.parse(letter?.details ?? "{}")).toMatchObject({ draftId: id });
    expect(rows.some((row) => row.action === "post.deleted" && row.targetId === postId)).toBe(true);
    expect(JSON.stringify(letter)).not.toContain("Preview one");
  });
});
