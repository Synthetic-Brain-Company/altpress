import { env } from "cloudflare:test";
import type { ModelInput, ModelProvider } from "@altpress/agents";
import { createAuth } from "@altpress/auth";
import { purgeTrash } from "@altpress/core";
import { createDb, eq, newsletterDrafts, posts, user } from "@altpress/db";
import { createTestOutbox } from "@altpress/email";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { runClock } from "../src/clock";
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
beforeEach(async () => {
  await resetDatabase();
  modelCalls = [];
  modelText = goodAnswer;
  modelFails = false;
  ownerCookie = await signIn("owner@example.com", "owner");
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

const remove = (id: string) => letters("DELETE", { cookie: ownerCookie }, `/${id}`);
const DAY = 86_400_000;

async function inTrashFor(postId: string, days: number) {
  await db()
    .update(posts)
    .set({ deletedAt: new Date(Date.now() - days * DAY) })
    .where(eq(posts.id, postId));
}

describe("the trash for letters", () => {
  it("keeps the deleted letter, hidden, until its draft post is removed for good", async () => {
    const { id, postId } = await makeLetter();
    await remove(id);
    expect(await db().select().from(newsletterDrafts)).toHaveLength(1);
    const list = (await (await letters("GET", { cookie: ownerCookie })).json()) as {
      items: unknown[];
    };
    expect(list.items).toEqual([]);
    await inTrashFor(postId, 29);
    expect(await purgeTrash(db())).toBe(0);
    expect(await db().select().from(newsletterDrafts)).toHaveLength(1);
  });

  it("removes the letter record with its post after 30 days, and leaves other letters", async () => {
    const gone = await makeLetter();
    const kept = await makeLetter();
    await remove(gone.id);
    await inTrashFor(gone.postId, 31);
    expect(await purgeTrash(db())).toBe(1);
    const rows = await db().select().from(newsletterDrafts);
    expect(rows.map((row) => row.id)).toEqual([kept.id]);
    expect((await letters("GET", { cookie: ownerCookie }, `/${kept.id}`)).status).toBe(200);
  });

  it("is removed by the 5-minute clock too", async () => {
    const { id, postId } = await makeLetter();
    await remove(id);
    await inTrashFor(postId, 31);
    await runClock(db(), new Date());
    expect(await db().select().from(newsletterDrafts)).toHaveLength(0);
  });

  it("does not remove a letter whose post was restored a moment before the clock", async () => {
    const { id, postId } = await makeLetter();
    await remove(id);
    await inTrashFor(postId, 31);
    await call("POST", `/posts/${postId}/restore`, { cookie: ownerCookie, body: {} });
    expect(await purgeTrash(db())).toBe(0);
    expect((await letters("GET", { cookie: ownerCookie }, `/${id}`)).status).toBe(200);
  });

  it("does not list a letter whose post was deleted from the posts list, and lists it again on restore", async () => {
    const { id, postId } = await makeLetter();
    await call("DELETE", `/posts/${postId}`, { cookie: ownerCookie });
    const hidden = (await (await letters("GET", { cookie: ownerCookie })).json()) as {
      items: unknown[];
    };
    expect(hidden.items).toEqual([]);
    await call("POST", `/posts/${postId}/restore`, { cookie: ownerCookie, body: {} });
    const back = (await (await letters("GET", { cookie: ownerCookie })).json()) as {
      items: { id: string }[];
    };
    expect(back.items.map((item) => item.id)).toEqual([id]);
  });

  it("does not give back a deleted letter for a retry with the same Idempotency-Key", async () => {
    const source = await makePost("The UPI fee", "The fee is small.");
    const write = () =>
      letters("POST", {
        cookie: ownerCookie,
        body: { postIds: [source] },
        headers: { "idempotency-key": "retry-1" },
      });
    const first = await write();
    expect(first.status).toBe(201);
    const firstId = ((await first.json()) as { draft: { id: string } }).draft.id;
    expect((await write()).status).toBe(200);
    await remove(firstId);
    const again = await write();
    expect(again.status).toBe(201);
    const second = ((await again.json()) as { draft: { id: string } }).draft.id;
    expect(second).not.toBe(firstId);
  });

  it("shows the draft post in the posts trash too, and the letter restore route brings both back (D-125)", async () => {
    const { id, postId } = await makeLetter();
    await remove(id);
    const trash = (await (await call("GET", "/posts/trash", { cookie: ownerCookie })).json()) as {
      data: { id: string }[];
    };
    expect(trash.data.map((post) => post.id)).toEqual([postId]);
    expect(
      (await letters("POST", { cookie: ownerCookie, body: {} }, `/${id}/restore`)).status,
    ).toBe(200);
    expect((await letters("GET", { cookie: ownerCookie }, `/${id}`)).status).toBe(200);
    expect((await call("GET", `/posts/${postId}`, { cookie: ownerCookie })).status).toBe(200);
  });
});
