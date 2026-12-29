import { env } from "cloudflare:test";
import type { ModelInput, ModelProvider } from "@altpress/agents";
import { createAuth } from "@altpress/auth";
import { createAgentKey, emptyLetterTrash } from "@altpress/core";
import { activityEntries, createDb, newsletterDrafts, posts, tags, user } from "@altpress/db";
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

const remove = (id: string, cookie = ownerCookie) => letters("DELETE", { cookie }, `/${id}`);
const empty = (init: { cookie?: string; bearer?: string } = {}) =>
  letters("POST", { ...init, body: {} }, "/trash/empty");
const trash = async (cookie = ownerCookie) =>
  (
    (await (await letters("GET", { cookie }, "/trash")).json()) as {
      items: { id: string }[];
    }
  ).items;
const owner = { type: "user", id: "usr_00000000000000000000000a", role: "owner" } as const;

describe("POST /api/v1/newsletter-drafts/trash/empty", () => {
  it("removes every deleted letter and its draft post at once, and says how many", async () => {
    const one = await makeLetter();
    const two = await makeLetter();
    await remove(one.id);
    await remove(two.id);
    const res = await empty({ cookie: ownerCookie });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ removed: 2, more: false });
    expect(await trash()).toEqual([]);
    expect(await db().select().from(newsletterDrafts)).toEqual([]);
    const left = await db().select({ id: posts.id }).from(posts);
    expect(left.map((row) => row.id).sort()).toEqual([one.source, two.source].sort());
  });

  it("keeps a letter that is not deleted, and its post", async () => {
    const gone = await makeLetter();
    const kept = await makeLetter();
    await remove(gone.id);
    expect(await (await empty({ cookie: ownerCookie })).json()).toEqual({
      removed: 1,
      more: false,
    });
    const rows = await db().select({ id: newsletterDrafts.id }).from(newsletterDrafts);
    expect(rows.map((row) => row.id)).toEqual([kept.id]);
    const postRows = await db().select({ id: posts.id }).from(posts);
    expect(postRows.map((row) => row.id)).toContain(kept.postId);
    expect(postRows.map((row) => row.id)).not.toContain(gone.postId);
  });

  it("does not touch a deleted post that is not a letter", async () => {
    const letter = await makeLetter();
    const plain = await makePost("A plain post", "Words.");
    await remove(letter.id);
    await call("DELETE", `/posts/${plain}`, { cookie: ownerCookie });
    await empty({ cookie: ownerCookie });
    const rows = await db().select({ id: posts.id, deletedAt: posts.deletedAt }).from(posts);
    const mine = rows.find((row) => row.id === plain);
    expect(mine?.deletedAt).not.toBeNull();
  });

  it("removes the tags of the draft post with it", async () => {
    const letter = await makeLetter();
    await call("PATCH", `/posts/${letter.postId}`, {
      cookie: ownerCookie,
      body: { tags: ["fees"] },
    });
    await remove(letter.id);
    expect((await db().select().from(tags)).length).toBeGreaterThan(0);
    await empty({ cookie: ownerCookie });
    const res = await call("GET", `/posts/${letter.postId}`, { cookie: ownerCookie });
    expect(res.status).toBe(404);
  });

  it("answers 0 when the trash is empty, and a second press is safe", async () => {
    const letter = await makeLetter();
    await remove(letter.id);
    expect(await (await empty({ cookie: ownerCookie })).json()).toEqual({
      removed: 1,
      more: false,
    });
    expect(await (await empty({ cookie: ownerCookie })).json()).toEqual({
      removed: 0,
      more: false,
    });
  });

  it("writes one entry for each letter removed, with the person who did it", async () => {
    const one = await makeLetter();
    const two = await makeLetter();
    await remove(one.id);
    await remove(two.id);
    await empty({ cookie: editorCookie });
    const entries = (await db().select().from(activityEntries)).filter(
      (entry) => entry.action === "newsletter.draft_emptied",
    );
    expect(entries.map((entry) => entry.targetId).sort()).toEqual([one.postId, two.postId].sort());
    for (const entry of entries) expect(entry.actorType).toBe("user");
    const details = JSON.parse(entries[0]?.details ?? "{}") as { draftId?: string };
    expect([one.id, two.id]).toContain(details.draftId);
  });

  it("lets an editor do it, and turns an author, a key and a visitor away", async () => {
    const letter = await makeLetter();
    await remove(letter.id);
    const key = await createAgentKey(
      db(),
      { type: "user", id: "usr_o", role: "owner" },
      { name: "A key", scopes: ["posts:read", "drafts:write"] },
    );
    expect((await empty({ cookie: authorCookie })).status).toBe(403);
    expect((await empty()).status).toBe(401);
    expect((await empty({ bearer: key.secret })).status).toBe(401);
    expect(await trash()).toHaveLength(1);
    expect((await empty({ cookie: editorCookie })).status).toBe(200);
    expect(await trash()).toEqual([]);
  });

  it("stops at 100 and says there is more, then a second press finishes", async () => {
    // 102 letters in the trash, made straight in the database (the model is not needed).
    const source = await makePost("Source", "Words.");
    const now = new Date();
    const ids = Array.from({ length: 102 }, (_, index) => ({
      post: `pst_${String(index).padStart(24, "0")}`,
      draft: `ndr_${String(index).padStart(24, "0")}`,
    }));
    for (let at = 0; at < ids.length; at += 5) {
      const chunk = ids.slice(at, at + 5);
      await db()
        .insert(posts)
        .values(
          chunk.map((id, index) => ({
            id: id.post,
            title: `Letter ${at + index}`,
            slug: `letter-${at + index}`,
            content: JSON.stringify(doc("x")),
            status: "draft" as const,
            createdByType: "user" as const,
            createdById: "usr_o",
            deletedAt: new Date(now.getTime() - (at + index) * 1000),
            createdAt: now,
            updatedAt: now,
          })),
        );
      await db()
        .insert(newsletterDrafts)
        .values(
          chunk.map((id) => ({
            id: id.draft,
            postId: id.post,
            runId: "run_x",
            subjectsJson: "[]",
            previewsJson: "[]",
            sourcePostIdsJson: JSON.stringify([source]),
            createdById: "usr_o",
            createdAt: now,
          })),
        );
    }
    expect(await (await empty({ cookie: ownerCookie })).json()).toEqual({
      removed: 100,
      more: true,
    });
    expect(await (await empty({ cookie: ownerCookie })).json()).toEqual({
      removed: 2,
      more: false,
    });
  });
});

describe("emptyLetterTrash in core", () => {
  it("refuses a key and an agent, and works for a person", async () => {
    const letter = await makeLetter();
    await remove(letter.id);
    await expect(
      emptyLetterTrash(db(), { type: "agent_key", id: "key_1", scopes: ["posts:read"] }),
    ).rejects.toMatchObject({
      code: "not_allowed",
    });
    await expect(emptyLetterTrash(db(), { type: "system" })).rejects.toMatchObject({
      code: "not_allowed",
    });
    expect(await emptyLetterTrash(db(), owner)).toEqual({ removed: 1, more: false });
  });

  it("refuses a person who may not delete posts, even if a route let them through", async () => {
    const letter = await makeLetter();
    await remove(letter.id);
    const author = { type: "user", id: "usr_00000000000000000000000b", role: "author" } as const;
    await expect(emptyLetterTrash(db(), author)).rejects.toMatchObject({ code: "not_allowed" });
    expect(await trash()).toHaveLength(1);
  });
});
