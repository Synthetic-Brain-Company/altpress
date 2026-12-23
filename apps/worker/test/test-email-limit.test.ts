import { env } from "cloudflare:test";
import { createAuth } from "@altpress/auth";
import { createAgentKey, TEST_EMAIL_LIMIT, TEST_EMAIL_WINDOW_MS } from "@altpress/core";
import { activityEntries, createDb, eq, posts, user } from "@altpress/db";
import { createTestOutbox } from "@altpress/email";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { outboxFor } from "../src/email";
import { resetDatabase } from "./migrate";

const BASE_URL = "http://localhost:8787";
const AUTH_SECRET = "made-up-test-secret-that-is-long-enough-123456";
const MASTER_KEY = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
const OWNER_ID = "usr_00000000000000000000000a";
const owner = { type: "user", id: OWNER_ID, role: "owner" } as const;
const testEnv = {
  ...env,
  ENV: "test",
  SITE_URL: BASE_URL,
  BETTER_AUTH_SECRET: AUTH_SECRET,
  MASTER_KEY,
} as unknown as Env;
const db = () => createDb(env.DB);
const app = createApp();

async function signIn(email: string, role: "owner" | "editor" | "author") {
  await db().insert(user).values({ name: "Example Person", email, emailVerified: true, role });
  const outbox = createTestOutbox({ ENV: "test" });
  const auth = createAuth({ db: db(), email: outbox, secret: AUTH_SECRET, baseURL: BASE_URL });
  const headers = new Headers({ origin: BASE_URL, host: "localhost:8787" });
  await auth.api.signInMagicLink({ body: { email }, headers });
  const url = outbox.messages.at(-1)?.text.match(/https?:\/\/\S+/)?.[0] ?? "";
  const token = new URL(url || BASE_URL).searchParams.get("token") ?? "";
  const response = await auth.api.magicLinkVerify({ query: { token }, headers, asResponse: true });
  return response.headers
    .getSetCookie()
    .map((line) => line.split(";")[0])
    .filter((pair) => pair?.includes("session_token"))
    .join("; ");
}

async function idOf(email: string) {
  const [row] = await db().select({ id: user.id }).from(user).where(eq(user.email, email));
  return (row as { id: string }).id;
}

function test(headers: Record<string, string>, body: unknown) {
  return app.request(
    `${BASE_URL}/api/v1/issues/test`,
    {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify(body),
    },
    testEnv,
  );
}

async function addPost() {
  const id = "pst_000000000000000000000001";
  await db()
    .insert(posts)
    .values({
      id,
      title: "Post 1",
      slug: "post-1",
      content: JSON.stringify({
        type: "doc",
        content: [{ type: "paragraph", content: [{ type: "text", text: "The words of it." }] }],
      }),
      status: "published",
      createdByType: "user",
      createdById: OWNER_ID,
      publishedAt: new Date(),
    });
  return id;
}

/** Adds `count` test emails to the log as if `personId` sent them `agoMs` ago, `gapMs` apart. */
async function logTests(personId: string, count: number, agoMs: number, gapMs = 0) {
  const now = Date.now();
  for (let i = 0; i < count; i += 1) {
    await db()
      .insert(activityEntries)
      .values({
        actorType: "user",
        actorId: personId,
        action: "issue.test_sent",
        targetType: "post",
        targetId: "pst_000000000000000000000001",
        at: new Date(now - agoMs + i * gapMs),
      });
  }
}

const mails = () => outboxFor(testEnv).messages;
type Problem = { error: { code: string; message: string } };

beforeEach(async () => {
  await resetDatabase();
  outboxFor(testEnv).clear();
});

describe("the limit on test emails", () => {
  it("allows the last one under the limit and refuses the next, with words and Retry-After", async () => {
    const postId = await addPost();
    const cookie = await signIn("owner@example.test", "owner");
    for (let i = 0; i < TEST_EMAIL_LIMIT; i += 1) {
      expect((await test({ cookie }, { postId })).status).toBe(200);
    }
    expect(mails()).toHaveLength(TEST_EMAIL_LIMIT);
    const res = await test({ cookie }, { postId });
    expect(res.status).toBe(429);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const wait = Number(res.headers.get("retry-after"));
    expect(wait).toBeGreaterThan(3500);
    expect(wait).toBeLessThanOrEqual(3600);
    const body = (await res.json()) as Problem;
    expect(body.error.code).toBe("rate_limited");
    expect(body.error.message).toBe(
      `You have sent ${TEST_EMAIL_LIMIT} test emails in the last hour. Try again in 60 minutes.`,
    );
    expect(mails()).toHaveLength(TEST_EMAIL_LIMIT);
  });

  it("counts a person's own tests only: another person may still send", async () => {
    const postId = await addPost();
    const ownerCookie = await signIn("owner@example.test", "owner");
    const editorCookie = await signIn("editor@example.test", "editor");
    await logTests(await idOf("owner@example.test"), TEST_EMAIL_LIMIT, 60_000);
    expect((await test({ cookie: ownerCookie }, { postId })).status).toBe(429);
    expect((await test({ cookie: editorCookie }, { postId })).status).toBe(200);
    expect(mails().map((mail) => mail.to)).toEqual(["editor@example.test"]);
  });

  it("only counts the last hour: older tests are free", async () => {
    const postId = await addPost();
    const cookie = await signIn("owner@example.test", "owner");
    await logTests(
      await idOf("owner@example.test"),
      TEST_EMAIL_LIMIT,
      TEST_EMAIL_WINDOW_MS + 60_000,
    );
    expect((await test({ cookie }, { postId })).status).toBe(200);
  });

  it("frees one place when the oldest test leaves the hour, and says when", async () => {
    const postId = await addPost();
    const cookie = await signIn("owner@example.test", "owner");
    const id = await idOf("owner@example.test");
    // 10 tests, the oldest 50 minutes ago, the rest a minute apart after it.
    await logTests(id, TEST_EMAIL_LIMIT, 50 * 60_000, 60_000);
    const res = await test({ cookie }, { postId });
    expect(res.status).toBe(429);
    const wait = Number(res.headers.get("retry-after"));
    expect(wait).toBeGreaterThan(9 * 60);
    expect(wait).toBeLessThanOrEqual(10 * 60);
    expect(((await res.json()) as Problem).error.message).toContain("Try again in 10 minutes.");
    // Nine in the hour is under the limit.
    await db().delete(activityEntries).where(eq(activityEntries.actorId, id));
    await logTests(id, TEST_EMAIL_LIMIT - 1, 50 * 60_000, 60_000);
    expect((await test({ cookie }, { postId })).status).toBe(200);
  });

  it("says one minute, not minutes, when one minute is left", async () => {
    const postId = await addPost();
    const cookie = await signIn("owner@example.test", "owner");
    await logTests(
      await idOf("owner@example.test"),
      TEST_EMAIL_LIMIT,
      TEST_EMAIL_WINDOW_MS - 30_000,
    );
    const res = await test({ cookie }, { postId });
    expect(res.status).toBe(429);
    expect(((await res.json()) as Problem).error.message).toContain("Try again in 1 minute.");
    expect(Number(res.headers.get("retry-after"))).toBeGreaterThanOrEqual(1);
  });

  it("does not count other log entries, or a refused test", async () => {
    const postId = await addPost();
    const cookie = await signIn("owner@example.test", "owner");
    const id = await idOf("owner@example.test");
    for (const action of ["post.created", "issue.requested", "issue.cancelled"]) {
      for (let i = 0; i < TEST_EMAIL_LIMIT; i += 1) {
        await db()
          .insert(activityEntries)
          .values({ actorType: "user", actorId: id, action, at: new Date() });
      }
    }
    // Nine tests by the person, plus one entry of another kind of actor with the same ID: the
    // key's entry must not count, so the person is still under the limit.
    await logTests(id, TEST_EMAIL_LIMIT - 1, 60_000);
    await db()
      .insert(activityEntries)
      .values({ actorType: "agent_key", actorId: id, action: "issue.test_sent", at: new Date() });
    expect((await test({ cookie }, { postId })).status).toBe(200);
    // That test made it ten. Refused tests write nothing, so the count stays and does not grow.
    expect((await test({ cookie }, { postId })).status).toBe(429);
    expect((await test({ cookie }, { postId })).status).toBe(429);
    const sent = await db()
      .select()
      .from(activityEntries)
      .where(eq(activityEntries.action, "issue.test_sent"));
    expect(sent).toHaveLength(TEST_EMAIL_LIMIT + 1);
  });

  it("does not hide a bad request: an unknown post is still 404 under the limit", async () => {
    const cookie = await signIn("owner@example.test", "owner");
    expect((await test({ cookie }, { postId: "pst_nothere" })).status).toBe(404);
    expect(mails()).toHaveLength(0);
  });

  it("an author, a key and a visitor still get 403 or 401, not 429", async () => {
    const postId = await addPost();
    await signIn("owner@example.test", "owner");
    const author = await signIn("author@example.test", "author");
    const key = await createAgentKey(db(), owner, { name: "K", scopes: ["send:request"] });
    await logTests(await idOf("author@example.test"), TEST_EMAIL_LIMIT, 60_000);
    expect((await test({ cookie: author }, { postId })).status).toBe(403);
    expect((await test({ authorization: `Bearer ${key.secret}` }, { postId })).status).toBe(403);
    expect((await test({}, { postId })).status).toBe(401);
  });
});
