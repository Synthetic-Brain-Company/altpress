import { env } from "cloudflare:test";
import type { ModelInput, ModelProvider } from "@altpress/agents";
import { createAuth } from "@altpress/auth";
import { createAgentKey } from "@altpress/core";
import { activityEntries, createDb, eq, issues, posts, user } from "@altpress/db";
import { createTestOutbox } from "@altpress/email";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { outboxFor } from "../src/email";
import { resetDatabase } from "./migrate";

const BASE_URL = "http://localhost:8787";
const AUTH_SECRET = "made-up-test-secret-that-is-long-enough-123456";
const MASTER_KEY = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
const testEnv = {
  ...env,
  ENV: "test",
  SITE_URL: BASE_URL,
  BETTER_AUTH_SECRET: AUTH_SECRET,
  MASTER_KEY,
} as unknown as Env;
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
  outboxFor(testEnv).clear();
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

const sendTest = (postId: string, init: { cookie?: string; bearer?: string } = {}) =>
  call("POST", "/issues/test", { ...init, body: { postId } });

describe("a test email of the Newsletter agent's letter (D-136)", () => {
  it("sends the draft post to the signed-in person's own address, and only there", async () => {
    const letter = await makeLetter();
    const res = await sendTest(letter.postId, { cookie: editorCookie });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ sent: true });
    const mails = outboxFor(testEnv).messages;
    expect(mails).toHaveLength(1);
    expect(mails[0]?.to).toBe("editor@example.com");
    expect(mails[0]?.text).toContain("Here is what we wrote.");
    expect(mails[0]?.html).toContain("Here is what we wrote.");
    expect(mails[0]?.html).toContain("The fee is small and fixed.");
  });

  it("uses the subject and preview the writer put in the email with 'Use in the email'", async () => {
    const letter = await makeLetter();
    const set = await call("PATCH", `/posts/${letter.postId}`, {
      cookie: ownerCookie,
      body: { emailSubject: "Two", emailPreview: "Preview two" },
    });
    expect(set.status).toBe(200);
    await sendTest(letter.postId, { cookie: ownerCookie });
    const mail = outboxFor(testEnv).messages[0];
    expect(mail?.subject).toBe("[Test] Two");
    expect(mail?.html).toContain("Preview two");
  });

  it("uses the post title when no subject was chosen", async () => {
    const letter = await makeLetter();
    await sendTest(letter.postId, { cookie: ownerCookie });
    expect(outboxFor(testEnv).messages[0]?.subject).toBe("[Test] This week: fees and bridges");
  });

  it("leaves the letter a draft, queues no issue and sends nothing to readers", async () => {
    const letter = await makeLetter();
    await sendTest(letter.postId, { cookie: ownerCookie });
    const [post] = await db().select().from(posts).where(eq(posts.id, letter.postId));
    expect(post?.status).toBe("draft");
    expect(post?.publishedAt).toBeNull();
    expect(await db().select().from(issues)).toHaveLength(0);
    expect(outboxFor(testEnv).messages.map((m) => m.to)).toEqual(["owner@example.com"]);
  });

  it("never leaves the unsubscribe placeholder in the mail", async () => {
    const letter = await makeLetter();
    await sendTest(letter.postId, { cookie: ownerCookie });
    const mail = outboxFor(testEnv).messages[0];
    expect(mail?.text).not.toContain("RESEND_UNSUBSCRIBE_URL");
    expect(mail?.html).not.toContain("RESEND_UNSUBSCRIBE_URL");
  });

  it("writes the activity log, with the person and no address", async () => {
    const letter = await makeLetter();
    await sendTest(letter.postId, { cookie: editorCookie });
    const rows = (await db().select().from(activityEntries)).filter(
      (entry) => entry.action === "issue.test_sent",
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      actorType: "user",
      targetType: "post",
      targetId: letter.postId,
    });
    expect(JSON.stringify(rows[0])).not.toContain("example.com");
  });

  it("turns an author, a key and a visitor away, and sends nothing", async () => {
    const letter = await makeLetter();
    const key = await createAgentKey(
      db(),
      { type: "user", id: "usr_00000000000000000000000a", role: "owner" },
      { name: "A key", scopes: ["send:request", "posts:read", "drafts:write"] },
    );
    expect((await sendTest(letter.postId, { cookie: authorCookie })).status).toBe(403);
    expect((await sendTest(letter.postId, { bearer: key.secret })).status).toBe(403);
    expect((await sendTest(letter.postId)).status).toBe(401);
    expect(outboxFor(testEnv).messages).toHaveLength(0);
  });

  it("does not send a deleted letter", async () => {
    const letter = await makeLetter();
    await letters("DELETE", { cookie: ownerCookie }, `/${letter.id}`);
    expect((await sendTest(letter.postId, { cookie: ownerCookie })).status).toBe(404);
    expect(outboxFor(testEnv).messages).toHaveLength(0);
  });
});
