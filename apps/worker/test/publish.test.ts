import { env } from "cloudflare:test";
import { createAuth } from "@altpress/auth";
import { activityEntries, createDb, eq, posts, user } from "@altpress/db";
import { createTestOutbox } from "@altpress/email";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { resetDatabase } from "./migrate";

const BASE_URL = "http://localhost:8787";
const AUTH_SECRET = "made-up-test-secret-that-is-long-enough-123456";
const MASTER_KEY = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
const testEnv = { ...env, SITE_URL: BASE_URL, BETTER_AUTH_SECRET: AUTH_SECRET, MASTER_KEY };
const db = () => createDb(env.DB);

async function signIn(email: string, role: "owner" | "editor" | "author" | "reader") {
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

function request(path: string, cookie?: string, method = "GET", body?: unknown) {
  const headers: Record<string, string> = {};
  if (cookie) headers.cookie = cookie;
  if (method !== "GET") headers["content-type"] = "application/json";
  return createApp().request(
    `${BASE_URL}/api/v1${path}`,
    { method, headers, body: method === "GET" ? undefined : JSON.stringify(body ?? {}) },
    testEnv,
  );
}

async function newDraft(cookie: string, title = "A draft") {
  const response = await request("/posts", cookie, "POST", { title });
  return ((await response.json()) as { id: string }).id;
}

beforeEach(resetDatabase);

describe("GET /api/v1/posts/{id}", () => {
  it("gives one post with its text", async () => {
    const cookie = await signIn("owner@example.com", "owner");
    const id = await newDraft(cookie);
    const response = await request(`/posts/${id}`, cookie);
    expect(response.status).toBe(200);
    const body = (await response.json()) as { id: string; content: { type: string } };
    expect(body.id).toBe(id);
    expect(body.content.type).toBe("doc");
  });

  it("answers 404 for an unknown post and for another author's post", async () => {
    const ownerCookie = await signIn("owner@example.com", "owner");
    const authorCookie = await signIn("author@example.com", "author");
    const id = await newDraft(ownerCookie);
    expect((await request(`/posts/${id}`, authorCookie)).status).toBe(404);
    expect((await request("/posts/pst_doesnotexist", ownerCookie)).status).toBe(404);
  });

  it("answers 401 without a session and 403 for a reader", async () => {
    const readerCookie = await signIn("reader@example.com", "reader");
    expect((await request("/posts/pst_x")).status).toBe(401);
    expect((await request("/posts/pst_x", readerCookie)).status).toBe(403);
  });
});

describe("POST /api/v1/posts/{id}/publish and /unpublish", () => {
  it("lets an owner publish and take down", async () => {
    const cookie = await signIn("owner@example.com", "owner");
    const id = await newDraft(cookie);

    const live = await request(`/posts/${id}/publish`, cookie, "POST");
    expect(live.status).toBe(200);
    const body = (await live.json()) as { status: string; publishedAt: string; delivery: string };
    expect(body.status).toBe("published");
    expect(body.delivery).toBe("web");
    expect(Date.parse(body.publishedAt)).not.toBeNaN();

    const down = await request(`/posts/${id}/unpublish`, cookie, "POST");
    expect(down.status).toBe(200);
    expect(((await down.json()) as { status: string }).status).toBe("draft");
    expect((await request(`/posts/${id}/unpublish`, cookie, "POST")).status).toBe(409);

    const actions = (await db().select().from(activityEntries)).map((row) => row.action);
    expect(actions).toContain("post.published");
    expect(actions).toContain("post.unpublished");
  });

  it("refuses an author, and lets an editor publish", async () => {
    const authorCookie = await signIn("author@example.com", "author");
    const editorCookie = await signIn("editor@example.com", "editor");
    const id = await newDraft(authorCookie);
    expect((await request(`/posts/${id}/publish`, authorCookie, "POST")).status).toBe(403);
    const [row] = await db().select().from(posts).where(eq(posts.id, id));
    expect(row?.status).toBe("draft");

    expect((await request(`/posts/${id}/publish`, editorCookie, "POST")).status).toBe(200);
    expect((await request(`/posts/${id}/unpublish`, authorCookie, "POST")).status).toBe(403);
  });

  it("answers 401 without a session and 403 for a reader", async () => {
    const readerCookie = await signIn("reader@example.com", "reader");
    for (const path of ["/posts/pst_x/publish", "/posts/pst_x/unpublish"]) {
      expect((await request(path, undefined, "POST")).status).toBe(401);
      expect((await request(path, readerCookie, "POST")).status).toBe(403);
    }
  });

  it("answers 404 for a post that is not there", async () => {
    const cookie = await signIn("owner@example.com", "owner");
    expect((await request("/posts/pst_nope/publish", cookie, "POST")).status).toBe(404);
    expect((await request("/posts/pst_nope/unpublish", cookie, "POST")).status).toBe(404);
  });

  it("an agent key cannot reach the publish route yet", async () => {
    const response = await createApp().request(
      `${BASE_URL}/api/v1/posts/pst_x/publish`,
      {
        method: "POST",
        headers: { authorization: "Bearer ap_notarealkey", "content-type": "application/json" },
        body: "{}",
      },
      testEnv,
    );
    expect(response.status).toBe(401);
  });
});
