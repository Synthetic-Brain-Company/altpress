import { env } from "cloudflare:test";
import { createAuth } from "@altpress/auth";
import { createAgentKey } from "@altpress/core";
import { activityEntries, createDb, issues, posts, user } from "@altpress/db";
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

function preview(headers: Record<string, string>, body: unknown) {
  return app.request(
    `${BASE_URL}/api/v1/issues/preview`,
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
      status: "draft",
      createdByType: "user",
      createdById: OWNER_ID,
      ...extra,
    });
  return id;
}

beforeEach(async () => {
  await resetDatabase();
  counter = 0;
  outboxFor(testEnv).clear();
});

describe("POST /api/v1/issues/preview", () => {
  it("gives the email as readers would get it, for a draft, and sends nothing", async () => {
    const postId = await addPost();
    const cookie = await signIn("owner@example.test", "owner");
    const res = await preview({ cookie }, { postId });
    expect(res.status).toBe(200);
    const body = (await res.json()) as Record<string, string>;
    expect(body.subject).toBe("Post 1");
    expect(body.html).toContain("The words of it.");
    expect(body.text).toContain("The words of it.");
    expect(outboxFor(testEnv).messages).toHaveLength(0);
    expect(await db().select().from(issues)).toHaveLength(0);
  });

  it("uses the subject and preview the writer chose", async () => {
    const postId = await addPost({
      emailSubject: "A better subject",
      emailPreview: "A short hint.",
    });
    const cookie = await signIn("owner@example.test", "owner");
    const body = (await (await preview({ cookie }, { postId })).json()) as Record<string, string>;
    expect(body.subject).toBe("A better subject");
    expect(body.preview).toBe("A short hint.");
    expect(body.html).toContain("A short hint.");
  });

  it("falls back to the start of the post for the preview text", async () => {
    const postId = await addPost();
    const cookie = await signIn("owner@example.test", "owner");
    const body = (await (await preview({ cookie }, { postId })).json()) as Record<string, string>;
    expect(body.preview).toBe("The words of it.");
  });

  it("never leaves the unsubscribe placeholder, and the answer holds no address of a reader", async () => {
    const postId = await addPost();
    const cookie = await signIn("owner@example.test", "owner");
    const text = await (await preview({ cookie }, { postId })).text();
    expect(text).not.toContain("RESEND_UNSUBSCRIBE_URL");
    expect(text).not.toContain("owner@example.test");
  });

  it("writes nothing to the activity log, because it changes nothing", async () => {
    const postId = await addPost();
    const cookie = await signIn("owner@example.test", "owner");
    await preview({ cookie }, { postId });
    expect(await db().select().from(activityEntries)).toHaveLength(0);
  });

  it("is for an owner or an editor only, as a person", async () => {
    const postId = await addPost();
    const owner = await signIn("owner@example.test", "owner");
    const editor = await signIn("editor@example.test", "editor");
    const author = await signIn("author@example.test", "author");
    expect((await preview({ cookie: editor }, { postId })).status).toBe(200);
    expect((await preview({ cookie: author }, { postId })).status).toBe(403);
    expect((await preview({}, { postId })).status).toBe(401);
    const key = await createAgentKey(
      db(),
      { type: "user", id: OWNER_ID, role: "owner" },
      { name: "K", scopes: ["send:request", "posts:read"] },
    );
    expect((await preview({ authorization: `Bearer ${key.secret}` }, { postId })).status).toBe(403);
    expect((await preview({ cookie: owner }, {})).status).toBe(400);
    expect((await preview({ cookie: owner }, { postId, to: "x@example.test" })).status).toBe(400);
  });

  it("says 404 for a missing post, a page and a deleted post", async () => {
    const page = await addPost({ kind: "page" });
    const gone = await addPost({ deletedAt: new Date() });
    const cookie = await signIn("owner@example.test", "owner");
    for (const postId of ["pst_nothere", page, gone]) {
      expect((await preview({ cookie }, { postId })).status).toBe(404);
    }
  });
});
