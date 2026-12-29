import { env } from "cloudflare:test";
import type { ModelInput, ModelProvider } from "@altpress/agents";
import { createAuth } from "@altpress/auth";
import { createAgentKey, deleteLetterForGood } from "@altpress/core";
import { activityEntries, createDb, newsletterDrafts, posts, user } from "@altpress/db";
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
const purge = (id: string, init: { cookie?: string; bearer?: string } = {}) =>
  letters("POST", { ...init, body: {} }, `/${id}/purge`);
const trash = async (cookie = ownerCookie) =>
  (
    (await (await letters("GET", { cookie }, "/trash")).json()) as {
      items: { id: string }[];
    }
  ).items;
const owner = { type: "user", id: "usr_00000000000000000000000a", role: "owner" } as const;

describe("POST /api/v1/newsletter-drafts/{id}/purge", () => {
  it("deletes one deleted letter and its draft post for good, and leaves the others", async () => {
    const one = await makeLetter();
    const two = await makeLetter();
    await remove(one.id);
    await remove(two.id);
    const res = await purge(one.id, { cookie: ownerCookie });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ removed: true });
    expect(await trash()).toEqual([expect.objectContaining({ id: two.id })]);
    const drafts = (await db().select({ id: newsletterDrafts.id }).from(newsletterDrafts)).map(
      (r) => r.id,
    );
    expect(drafts).toEqual([two.id]);
    const left = (await db().select({ id: posts.id }).from(posts)).map((r) => r.id);
    expect(left).not.toContain(one.postId);
    expect(left).toContain(two.postId);
  });

  it("never removes a letter that is not deleted", async () => {
    const live = await makeLetter();
    expect((await purge(live.id, { cookie: ownerCookie })).status).toBe(404);
    const rows = await db().select({ id: newsletterDrafts.id }).from(newsletterDrafts);
    expect(rows.map((r) => r.id)).toEqual([live.id]);
  });

  it("answers 404 when it is gone, so a second press is safe", async () => {
    const letter = await makeLetter();
    await remove(letter.id);
    expect((await purge(letter.id, { cookie: ownerCookie })).status).toBe(200);
    expect((await purge(letter.id, { cookie: ownerCookie })).status).toBe(404);
  });

  it("writes an entry with the person, the letter and the post", async () => {
    const letter = await makeLetter();
    await remove(letter.id);
    await purge(letter.id, { cookie: editorCookie });
    const entries = (await db().select().from(activityEntries)).filter(
      (entry) => entry.action === "newsletter.draft_removed",
    );
    expect(entries).toHaveLength(1);
    expect(entries[0]?.actorType).toBe("user");
    expect(entries[0]?.targetId).toBe(letter.postId);
    expect(JSON.parse(entries[0]?.details ?? "{}")).toEqual({
      draftId: letter.id,
      status: "draft",
    });
  });

  it("lets an editor do it, and turns an author, a key and a visitor away", async () => {
    const letter = await makeLetter();
    await remove(letter.id);
    const key = await createAgentKey(
      db(),
      { type: "user", id: "usr_o", role: "owner" },
      { name: "A key", scopes: ["posts:read", "drafts:write"] },
    );
    expect((await purge(letter.id, { cookie: authorCookie })).status).toBe(403);
    expect((await purge(letter.id)).status).toBe(401);
    expect((await purge(letter.id, { bearer: key.secret })).status).toBe(401);
    expect(await trash()).toHaveLength(1);
    expect((await purge(letter.id, { cookie: editorCookie })).status).toBe(200);
    expect(await trash()).toEqual([]);
  });
});

describe("deleteLetterForGood in core", () => {
  it("refuses a key, the system and an author, and works for a person", async () => {
    const letter = await makeLetter();
    await remove(letter.id);
    await expect(
      deleteLetterForGood(
        db(),
        { type: "agent_key", id: "key_1", scopes: ["posts:read"] },
        letter.id,
      ),
    ).rejects.toMatchObject({ code: "not_allowed" });
    await expect(deleteLetterForGood(db(), { type: "system" }, letter.id)).rejects.toMatchObject({
      code: "not_allowed",
    });
    const author = { type: "user", id: "usr_00000000000000000000000b", role: "author" } as const;
    await expect(deleteLetterForGood(db(), author, letter.id)).rejects.toMatchObject({
      code: "not_allowed",
    });
    await deleteLetterForGood(db(), owner, letter.id);
    await expect(deleteLetterForGood(db(), owner, letter.id)).rejects.toMatchObject({
      code: "not_found",
    });
  });
});
