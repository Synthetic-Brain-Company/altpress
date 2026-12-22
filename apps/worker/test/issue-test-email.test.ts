import { env } from "cloudflare:test";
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
const OWNER_ID = "usr_00000000000000000000000a";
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

let counter = 0;
async function addPost(extra: Partial<typeof posts.$inferInsert> = {}) {
  counter += 1;
  const id = `pst_${String(counter).padStart(24, "0")}`;
  await db()
    .insert(posts)
    .values({
      id,
      title: `Post ${counter}`,
      slug: `post-${counter}`,
      content: JSON.stringify({
        type: "doc",
        content: [{ type: "paragraph", content: [{ type: "text", text: "The words of it." }] }],
      }),
      status: "published",
      createdByType: "user",
      createdById: OWNER_ID,
      publishedAt: new Date(),
      ...extra,
    });
  return id;
}

beforeEach(async () => {
  await resetDatabase();
  counter = 0;
  outboxFor(testEnv).clear();
});

describe("POST /api/v1/issues/test", () => {
  it("sends the post to the signed-in person's own address, and only there", async () => {
    const postId = await addPost();
    const cookie = await signIn("owner@example.test", "owner");
    const res = await test({ cookie }, { postId });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ sent: true });
    const mails = outboxFor(testEnv).messages;
    expect(mails).toHaveLength(1);
    expect(mails[0]?.to).toBe("owner@example.test");
    expect(mails[0]?.subject).toBe("[Test] Post 1");
    expect(mails[0]?.text).toContain("The words of it.");
    expect(mails[0]?.html).toContain("The words of it.");
    expect(mails[0]?.idempotencyKey).toMatch(/^test-/);
  });

  it("an editor gets it at their own address", async () => {
    const postId = await addPost();
    await signIn("owner@example.test", "owner");
    const cookie = await signIn("editor@example.test", "editor");
    expect((await test({ cookie }, { postId })).status).toBe(200);
    expect(outboxFor(testEnv).messages.map((m) => m.to)).toEqual(["editor@example.test"]);
  });

  it("never leaves the unsubscribe placeholder in the mail", async () => {
    const postId = await addPost();
    const cookie = await signIn("owner@example.test", "owner");
    await test({ cookie }, { postId });
    const mail = outboxFor(testEnv).messages[0];
    expect(mail?.text).not.toContain("RESEND_UNSUBSCRIBE_URL");
    expect(mail?.html).not.toContain("RESEND_UNSUBSCRIBE_URL");
    expect(mail?.html).toContain(`href="${BASE_URL}/"`);
  });

  it("works for a draft too, and queues no issue", async () => {
    const postId = await addPost({ status: "draft", publishedAt: null });
    const cookie = await signIn("owner@example.test", "owner");
    expect((await test({ cookie }, { postId })).status).toBe(200);
    expect(await db().select().from(issues)).toHaveLength(0);
  });

  it("writes the activity log, with no address in it", async () => {
    const postId = await addPost();
    const cookie = await signIn("owner@example.test", "owner");
    await test({ cookie }, { postId });
    const rows = await db()
      .select()
      .from(activityEntries)
      .where(eq(activityEntries.action, "issue.test_sent"));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ targetType: "post", targetId: postId });
    expect(JSON.stringify(rows[0])).not.toContain("example.test");
  });

  it("refuses an address in the body, an author, a key, a visitor and bad input", async () => {
    const postId = await addPost();
    const owner = await signIn("owner@example.test", "owner");
    const author = await signIn("author@example.test", "author");
    expect((await test({ cookie: owner }, { postId, to: "x@example.test" })).status).toBe(400);
    expect((await test({ cookie: owner }, {})).status).toBe(400);
    expect((await test({ cookie: author }, { postId })).status).toBe(403);
    expect((await test({}, { postId })).status).toBe(401);
    const key = await createAgentKey(
      db(),
      { type: "user", id: OWNER_ID, role: "owner" },
      { name: "K", scopes: ["send:request", "posts:read"] },
    );
    expect((await test({ authorization: `Bearer ${key.secret}` }, { postId })).status).toBe(403);
    expect(outboxFor(testEnv).messages).toHaveLength(0);
    expect(
      await db()
        .select()
        .from(activityEntries)
        .where(eq(activityEntries.action, "issue.test_sent")),
    ).toHaveLength(0);
  });

  it("says 404 for a missing post, a page and a deleted post", async () => {
    const page = await addPost({ kind: "page" });
    const gone = await addPost({ deletedAt: new Date() });
    const cookie = await signIn("owner@example.test", "owner");
    for (const postId of ["pst_nothere", page, gone]) {
      expect((await test({ cookie }, { postId })).status).toBe(404);
    }
    expect(outboxFor(testEnv).messages).toHaveLength(0);
  });

  it("says why when the mail could not go out, and logs nothing", async () => {
    const postId = await addPost();
    const cookie = await signIn("owner@example.test", "owner");
    // Outside tests the mail goes through Resend. Nothing is saved here, so it cannot go.
    const ctx = {
      waitUntil() {},
      passThroughOnException() {},
      exports: { ResendGate: { getByName: () => ({ fetch: () => new Response("{}") }) } },
    } as unknown as ExecutionContext;
    const res = await app.request(
      `${BASE_URL}/api/v1/issues/test`,
      {
        method: "POST",
        headers: { "content-type": "application/json", cookie },
        body: JSON.stringify({ postId }),
      },
      { ...testEnv, ENV: "production" } as unknown as Env,
      ctx,
    );
    expect(res.status).toBe(502);
    const body = (await res.json()) as { error: { code: string; message: string } };
    expect(body.error.code).toBe("email_failed");
    expect(body.error.message).toContain("not set up");
    expect(
      await db()
        .select()
        .from(activityEntries)
        .where(eq(activityEntries.action, "issue.test_sent")),
    ).toHaveLength(0);
  });
});
