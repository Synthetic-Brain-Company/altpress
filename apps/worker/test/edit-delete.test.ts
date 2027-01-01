import { env } from "cloudflare:test";
import { createAuth } from "@altpress/auth";
import { type Actor, createAgentKey } from "@altpress/core";
import { createDb, eq, posts, user } from "@altpress/db";
import { createTestOutbox } from "@altpress/email";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { resetDatabase } from "./migrate";

const BASE_URL = "http://localhost:8787";
const AUTH_SECRET = "made-up-test-secret-that-is-long-enough-123456";
const MASTER_KEY = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
const testEnv = { ...env, SITE_URL: BASE_URL, BETTER_AUTH_SECRET: AUTH_SECRET, MASTER_KEY };
const db = () => createDb(env.DB);
const owner: Actor = { type: "user", id: "usr_00000000000000000000000a", role: "owner" };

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

function call(
  path: string,
  init: { cookie?: string; bearer?: string; method?: string; body?: unknown } = {},
) {
  const headers: Record<string, string> = {};
  if (init.cookie) headers.cookie = init.cookie;
  if (init.bearer) headers.authorization = `Bearer ${init.bearer}`;
  const method = init.method ?? "GET";
  const hasBody = method !== "GET" && method !== "DELETE";
  if (hasBody) headers["content-type"] = "application/json";
  return createApp().request(
    `${BASE_URL}/api/v1${path}`,
    { method, headers, body: hasBody ? JSON.stringify(init.body ?? {}) : undefined },
    testEnv,
  );
}

async function newDraft(cookie: string, title = "A draft") {
  const response = await call("/posts", { cookie, method: "POST", body: { title } });
  return ((await response.json()) as { id: string }).id;
}

beforeEach(resetDatabase);

describe("PATCH /api/v1/posts/{id}", () => {
  it("changes the fields that are sent, and the address of a draft follows the title", async () => {
    const cookie = await signIn("owner@example.com", "owner");
    const id = await newDraft(cookie, "Old title");
    const response = await call(`/posts/${id}`, {
      cookie,
      method: "PATCH",
      body: { title: "New title", content: { type: "doc", content: [] } },
    });
    expect(response.status).toBe(200);
    const body = (await response.json()) as { title: string; slug: string; subtitle: string };
    expect(body.title).toBe("New title");
    // The address of a draft that was never live follows its title (D-156).
    expect(body.slug).toBe("new-title");
    expect(body.subtitle).toBe("");
  });

  it("keeps an address the writer typed when the title changes", async () => {
    const cookie = await signIn("owner@example.com", "owner");
    const id = await newDraft(cookie, "Old title");
    await call(`/posts/${id}`, { cookie, method: "PATCH", body: { slug: "chosen-address" } });
    const response = await call(`/posts/${id}`, {
      cookie,
      method: "PATCH",
      body: { title: "New title" },
    });
    expect(((await response.json()) as { slug: string }).slug).toBe("chosen-address");
  });

  it("answers 400 for an empty body, an unknown field and a bad value", async () => {
    const cookie = await signIn("owner@example.com", "owner");
    const id = await newDraft(cookie);
    for (const body of [
      {},
      { nonsense: "x" },
      { title: "" },
      { content: { type: "html" } },
      { status: "published" },
    ]) {
      const response = await call(`/posts/${id}`, { cookie, method: "PATCH", body });
      expect(response.status, JSON.stringify(body)).toBe(400);
    }
    // It cannot be used to publish.
    const [row] = await db().select().from(posts).where(eq(posts.id, id));
    expect(row?.status).toBe("draft");
  });

  it("answers 404 for a missing post and 401 or 403 without the right to use it", async () => {
    const cookie = await signIn("owner@example.com", "owner");
    expect(
      (await call("/posts/pst_nope", { cookie, method: "PATCH", body: { title: "X" } })).status,
    ).toBe(404);
    expect((await call("/posts/pst_nope", { method: "PATCH", body: { title: "X" } })).status).toBe(
      401,
    );
  });

  it("lets a key edit its own draft, but not a person's post or a live one", async () => {
    const cookie = await signIn("owner@example.com", "owner");
    const { secret } = await createAgentKey(db(), owner, {
      name: "Writer",
      scopes: ["drafts:write", "posts:read", "publish:request"],
    });
    const made = await call("/posts", {
      bearer: secret,
      method: "POST",
      body: { title: "Agent draft" },
    });
    const mine = ((await made.json()) as { id: string }).id;
    expect(
      (await call(`/posts/${mine}`, { bearer: secret, method: "PATCH", body: { title: "Better" } }))
        .status,
    ).toBe(200);

    const theirs = await newDraft(cookie, "Person's draft");
    expect(
      (await call(`/posts/${theirs}`, { bearer: secret, method: "PATCH", body: { title: "X" } }))
        .status,
    ).toBe(403);

    // A waiting request is closed by an edit.
    const asked = await call(`/posts/${mine}/publish`, { bearer: secret, method: "POST" });
    const approvalId = ((await asked.json()) as { approval: { id: string } }).approval.id;
    await call(`/posts/${mine}`, {
      bearer: secret,
      method: "PATCH",
      body: { title: "Changed again" },
    });
    expect(
      (await call(`/approvals/${approvalId}/approve`, { cookie, method: "POST" })).status,
    ).toBe(409);
    const [row] = await db().select().from(posts).where(eq(posts.id, mine));
    expect(row?.status).toBe("draft");
  });
});

describe("DELETE /api/v1/posts/{id}", () => {
  it("deletes for an owner and an editor with 204, and the post is gone", async () => {
    const ownerCookie = await signIn("owner@example.com", "owner");
    const editorCookie = await signIn("editor@example.com", "editor");
    const first = await newDraft(ownerCookie, "One");
    const second = await newDraft(ownerCookie, "Two");
    for (const [id, cookie] of [
      [first, ownerCookie],
      [second, editorCookie],
    ] as const) {
      const response = await call(`/posts/${id}`, { cookie, method: "DELETE" });
      expect(response.status).toBe(204);
      expect((await call(`/posts/${id}`, { cookie: ownerCookie })).status).toBe(404);
    }
    const list = (await (await call("/posts", { cookie: ownerCookie })).json()) as {
      counts: { all: number };
    };
    expect(list.counts.all).toBe(0);
  });

  it("refuses an author and a key, and without a session answers 401", async () => {
    const ownerCookie = await signIn("owner@example.com", "owner");
    const authorCookie = await signIn("author@example.com", "author");
    const id = await newDraft(authorCookie);
    expect((await call(`/posts/${id}`, { cookie: authorCookie, method: "DELETE" })).status).toBe(
      403,
    );
    const { secret } = await createAgentKey(db(), owner, {
      name: "All",
      scopes: ["posts:read", "drafts:write", "publish:request", "send:request", "approvals:read"],
    });
    expect((await call(`/posts/${id}`, { bearer: secret, method: "DELETE" })).status).toBe(403);
    expect((await call(`/posts/${id}`, { method: "DELETE" })).status).toBe(401);
    const [row] = await db().select().from(posts).where(eq(posts.id, id));
    expect(row?.deletedAt).toBeNull();
    expect((await call("/posts/pst_nope", { cookie: ownerCookie, method: "DELETE" })).status).toBe(
      404,
    );
  });
});
