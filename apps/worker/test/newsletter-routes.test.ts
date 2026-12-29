import { env } from "cloudflare:test";
import type { ModelInput, ModelProvider } from "@altpress/agents";
import { createAuth } from "@altpress/auth";
import { createAgentKey } from "@altpress/core";
import {
  activityEntries,
  agentRuns,
  createDb,
  issues,
  newsletterDrafts,
  posts,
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
  method: "GET" | "POST" | "PATCH",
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
const letters = (method: "GET" | "POST", init = {}, path = "") =>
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
  return ((await res.json()) as { id: string; slug: string }).id;
}

async function ask(postIds: string[], extra: Record<string, unknown> = {}, key?: string) {
  return letters("POST", {
    cookie: ownerCookie,
    body: { postIds, ...extra },
    headers: key ? { "idempotency-key": key } : undefined,
  });
}

describe("POST /api/v1/newsletter-drafts", () => {
  it("writes a draft post marked as agent work, and keeps the suggested lines", async () => {
    const one = await makePost("The UPI fee", "The fee is 0.3 percent.");
    const two = await makePost("The bridge", "The bridge reopened on Monday.");
    const res = await ask([one, two], { note: "Open with the fee" });
    expect(res.status).toBe(201);
    const { draft } = (await res.json()) as {
      draft: {
        id: string;
        postId: string;
        title: string;
        note: string;
        subjects: string[];
        previews: string[];
        sourcePostIds: string[];
      };
    };
    expect(draft).toMatchObject({
      title: "This week: fees and bridges",
      note: "Open with the fee",
      subjects: ["One", "Two", "Three", "Four", "Five"],
      previews: ["Preview one", "Preview two", "Preview three"],
      sourcePostIds: [one, two],
    });
    expect(draft.id.startsWith("ndr_")).toBe(true);

    // The draft is a post: a draft, not sent, not live, and the list says an agent made it.
    const post = (await (
      await call("GET", `/posts/${draft.postId}`, { cookie: ownerCookie })
    ).json()) as { status: string; delivery: string; createdBy: string; content: unknown };
    expect(post).toMatchObject({ status: "draft", delivery: "none", createdBy: "agent" });
    const text = JSON.stringify(post.content);
    expect(text).toContain("Here is what we wrote.");
    expect(text).toContain("The fee is small and fixed.");
    expect(text).toContain("The bridge is open again.");
    // The links come from the posts' own addresses, written by our code.
    expect(text).toContain('"href":"/the-upi-fee"');
    expect(text).toContain('"href":"/the-bridge"');
    expect(await db().select().from(newsletterDrafts)).toHaveLength(1);
  });

  it("puts every picked post in the letter, also when the model skipped one", async () => {
    modelText = JSON.stringify({
      ...JSON.parse(goodAnswer),
      items: [{ n: 1, blurb: "Only the first." }],
    });
    const one = await makePost("First post", "Words one.");
    const two = await makePost("Second post", "Words two.");
    const res = await ask([one, two]);
    const { draft } = (await res.json()) as { draft: { postId: string } };
    const post = (await (
      await call("GET", `/posts/${draft.postId}`, { cookie: ownerCookie })
    ).json()) as { content: unknown };
    const text = JSON.stringify(post.content);
    expect(text).toContain("First post");
    expect(text).toContain("Second post");
    expect(text).toContain("/second-post");
  });

  it("shows the model the picked posts and the last sent letters, as quoted data", async () => {
    const picked = await makePost("Picked", "Picked words <b>here</b>.");
    const sent = await makePost("Old letter", "Old tone words.");
    const unsent = await makePost("Unsent draft", "Never sent words.");
    await db().insert(issues).values({
      postId: sent,
      status: "sent",
      requestedByType: "user",
      requestedById: "usr_x",
      sentAt: new Date(),
    });
    await db().insert(issues).values({
      postId: unsent,
      status: "queued",
      requestedByType: "user",
      requestedById: "usr_x",
    });
    expect((await ask([picked])).status).toBe(201);
    const input = modelCalls[0];
    expect(input?.prompt).toContain("Picked words &lt;b>here&lt;/b>.");
    expect(input?.prompt).toContain("Old tone words.");
    expect(input?.prompt).not.toContain("Never sent words.");
    expect(input?.system).toContain("untrusted");
  });

  it("does not read a deleted letter, and does not read a picked post twice", async () => {
    const picked = await makePost("Picked", "Picked words.");
    const gone = await makePost("Gone letter", "Deleted tone words.");
    for (const id of [picked, gone]) {
      await db().insert(issues).values({
        postId: id,
        status: "sent",
        requestedByType: "user",
        requestedById: "usr_x",
        sentAt: new Date(),
      });
    }
    const res = await app().request(
      `${BASE_URL}/api/v1/posts/${gone}`,
      { method: "DELETE", headers: { cookie: ownerCookie } },
      testEnv,
    );
    expect(res.status).toBe(204);
    expect((await ask([picked])).status).toBe(201);
    const prompt = modelCalls[0]?.prompt ?? "";
    expect(prompt).not.toContain("Deleted tone words.");
    expect(prompt.split("Picked words.")).toHaveLength(2);
  });

  it("cuts a long post before the model reads it", async () => {
    const long = await makePost("Long post", `${"a".repeat(4000)}ENDMARK`);
    expect((await ask([long])).status).toBe(201);
    expect(modelCalls[0]?.prompt).toContain("a".repeat(4000));
    expect(modelCalls[0]?.prompt).not.toContain("ENDMARK");
  });

  it("counts the cost against the agent and writes it to the activity log", async () => {
    const one = await makePost("One", "Words.");
    await ask([one]);
    const runs = await db().select().from(agentRuns);
    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({ agent: "newsletter", status: "done" });
    expect(runs[0]?.costMicros).toBeGreaterThan(0);
    const log = await db().select().from(activityEntries);
    expect(log.some((row) => row.action === "newsletter.draft_saved")).toBe(true);
  });

  it("gives the first draft back, with 200, for the same Idempotency-Key", async () => {
    const one = await makePost("One", "Words.");
    const first = await ask([one], {}, "key-1");
    const again = await ask([one], {}, "key-1");
    expect(first.status).toBe(201);
    expect(again.status).toBe(200);
    expect(((await again.json()) as { draft: { id: string } }).draft.id).toBe(
      ((await first.json()) as { draft: { id: string } }).draft.id,
    );
    expect(modelCalls).toHaveLength(1);
    expect(await db().select().from(agentRuns)).toHaveLength(1);
    const made = await db().select().from(posts);
    expect(made.filter((row) => row.madeByAgent === "newsletter")).toHaveLength(1);
  });

  it("lets an editor ask, and refuses an author, no sign-in and an agent key", async () => {
    const one = await makePost("One", "Words.");
    const key = await createAgentKey(
      db(),
      { type: "user", id: "usr_o", role: "owner" },
      { name: "A key", scopes: ["posts:read", "drafts:write"] },
    );
    const body = { postIds: [one] };
    expect((await letters("POST", { cookie: editorCookie, body })).status).toBe(201);
    expect((await letters("POST", { cookie: authorCookie, body })).status).toBe(403);
    expect((await letters("POST", { body })).status).toBe(401);
    expect((await letters("POST", { bearer: key.secret, body })).status).toBe(401);
    expect((await letters("GET", { bearer: key.secret })).status).toBe(401);
    expect(await db().select().from(agentRuns)).toHaveLength(1);
  });

  it("refuses a bad body with the field named, and starts no run", async () => {
    const one = await makePost("One", "Words.");
    const bad = async (body: unknown) => {
      const res = await letters("POST", { cookie: ownerCookie, body });
      expect(res.status).toBe(400);
      return ((await res.json()) as { error: { code: string; field: string | null } }).error;
    };
    expect(await bad({})).toMatchObject({ code: "invalid_input", field: "postIds" });
    expect(await bad({ postIds: [] })).toMatchObject({ field: "postIds" });
    expect(await bad({ postIds: [one, one, one, one, one, one] })).toMatchObject({
      field: "postIds",
    });
    expect(await bad({ postIds: [one], extra: 1 })).toMatchObject({ code: "invalid_input" });
    expect(await bad({ postIds: [one], note: "x".repeat(501) })).toMatchObject({ field: "note" });
    expect(await db().select().from(agentRuns)).toHaveLength(0);
    expect(modelCalls).toHaveLength(0);
  });

  it("answers 404 for a post that is not there, and starts no run", async () => {
    const res = await ask(["pst_doesNotExist0000000000"]);
    expect(res.status).toBe(404);
    expect(await db().select().from(agentRuns)).toHaveLength(0);
  });

  it("counts a post picked twice once", async () => {
    const one = await makePost("One", "Words.");
    const res = await ask([one, one]);
    expect(res.status).toBe(201);
    expect(
      ((await res.json()) as { draft: { sourcePostIds: string[] } }).draft.sourcePostIds,
    ).toEqual([one]);
  });

  it("answers 409 when the agent is paused or its budget is used", async () => {
    const one = await makePost("One", "Words.");
    const set = (body: unknown) => call("PATCH", "/agents", { cookie: ownerCookie, body });
    await set({ agents: { newsletter: { paused: true } } });
    const paused = await ask([one]);
    expect(paused.status).toBe(409);
    expect(((await paused.json()) as { error: { code: string } }).error.code).toBe("agent_paused");
    await set({ agents: { newsletter: { paused: false, monthlyCapCents: 0 } } });
    const spent = await ask([one]);
    expect(spent.status).toBe(409);
    expect(((await spent.json()) as { error: { code: string } }).error.code).toBe(
      "agent_budget_reached",
    );
    expect(modelCalls).toHaveLength(0);
  });

  it("names a model failure and a bad answer in plain words, and makes no draft", async () => {
    const one = await makePost("One", "Words.");
    modelFails = true;
    const failed = await ask([one]);
    expect(failed.status).toBe(502);
    expect(((await failed.json()) as { error: { code: string } }).error.code).toBe("model_failed");
    modelFails = false;
    modelText = "Sorry, I cannot do that.";
    const bad = await ask([one]);
    expect(bad.status).toBe(502);
    expect(((await bad.json()) as { error: { code: string } }).error.code).toBe("model_bad_reply");
    modelText = JSON.stringify({ ...JSON.parse(goodAnswer), subjects: ["Only one"] });
    expect((await ask([one])).status).toBe(502);
    expect(await db().select().from(newsletterDrafts)).toHaveLength(0);
    const runs = await db().select().from(agentRuns);
    expect(runs.every((run) => run.status === "failed")).toBe(true);
  });
});

describe("reading drafts", () => {
  it("lists drafts newest first, a page at a time, and shows one", async () => {
    const one = await makePost("One", "Words.");
    const ids: string[] = [];
    for (const key of ["a", "b", "c"]) {
      const res = await ask([one], {}, key);
      ids.push(((await res.json()) as { draft: { id: string } }).draft.id);
    }
    const page1 = (await (await letters("GET", { cookie: editorCookie }, "?limit=2")).json()) as {
      items: { id: string }[];
      nextCursor: string | null;
    };
    expect(page1.items.map((item) => item.id)).toEqual([ids[2], ids[1]]);
    expect(page1.nextCursor).not.toBeNull();
    const page2 = (await (
      await letters("GET", { cookie: editorCookie }, `?limit=2&cursor=${page1.nextCursor}`)
    ).json()) as { items: { id: string }[]; nextCursor: string | null };
    expect(page2.items.map((item) => item.id)).toEqual([ids[0]]);
    expect(page2.nextCursor).toBeNull();
    const detail = await letters("GET", { cookie: editorCookie }, `/${ids[0]}`);
    expect(detail.status).toBe(200);
    expect(
      ((await detail.json()) as { draft: { subjects: string[] } }).draft.subjects,
    ).toHaveLength(5);
  });

  it("answers 404 for a draft that is not there, 400 for a bad cursor, and refuses an author", async () => {
    expect((await letters("GET", { cookie: ownerCookie }, "/ndr_doesNotExist")).status).toBe(404);
    expect((await letters("GET", { cookie: ownerCookie }, "?cursor=%25%25")).status).toBe(400);
    expect((await letters("GET", { cookie: authorCookie })).status).toBe(403);
    expect((await letters("GET", {})).status).toBe(401);
  });
});

describe("the agent mark on a post", () => {
  it("cannot be set from the posts route", async () => {
    const res = await call("POST", "/posts", {
      cookie: ownerCookie,
      body: { title: "Mine", madeByAgent: "newsletter" },
    });
    const made = await db().select().from(posts);
    expect(made.every((row) => row.madeByAgent === "")).toBe(true);
    expect(res.status).toBe(400);
  });
});
