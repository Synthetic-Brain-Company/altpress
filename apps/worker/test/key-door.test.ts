import { env } from "cloudflare:test";
import { createAuth } from "@altpress/auth";
import { type Actor, createAgentKey, revokeAgentKey } from "@altpress/core";
import { activityEntries, approvalRequests, createDb, eq, posts, user } from "@altpress/db";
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

async function signIn(email: string, role: "owner" | "editor") {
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
  init: {
    bearer?: string;
    cookie?: string;
    method?: string;
    body?: unknown;
    headers?: Record<string, string>;
  } = {},
) {
  const headers: Record<string, string> = { ...init.headers };
  if (init.bearer) headers.authorization = `Bearer ${init.bearer}`;
  if (init.cookie) headers.cookie = init.cookie;
  const method = init.method ?? "GET";
  if (method !== "GET" && method !== "DELETE") headers["content-type"] = "application/json";
  return createApp().request(
    `${BASE_URL}/api/v1${path}`,
    {
      method,
      headers,
      body: method === "GET" || method === "DELETE" ? undefined : JSON.stringify(init.body ?? {}),
    },
    testEnv,
  );
}

async function newKey(scopes: string[], name = "Test key") {
  return createAgentKey(db(), owner, { name, scopes });
}

beforeEach(resetDatabase);

describe("an agent key on the posts routes", () => {
  it("reads posts with posts:read, and is refused without it", async () => {
    const cookie = await signIn("owner@example.com", "owner");
    const made = await call("/posts", { cookie, method: "POST", body: { title: "Mine" } });
    const id = ((await made.json()) as { id: string }).id;

    const reader = await newKey(["posts:read"]);
    expect((await call("/posts", { bearer: reader.secret })).status).toBe(200);
    const one = await call(`/posts/${id}`, { bearer: reader.secret });
    expect(one.status).toBe(200);

    const blind = await newKey(["drafts:write"], "No read");
    expect((await call("/posts", { bearer: blind.secret })).status).toBe(403);
    expect((await call(`/posts/${id}`, { bearer: blind.secret })).status).toBe(403);
  });

  it("makes a draft with drafts:write, marked as an agent's, and logs the key", async () => {
    const { key, secret } = await newKey(["drafts:write"]);
    const response = await call("/posts", {
      bearer: secret,
      method: "POST",
      body: { title: "By an agent" },
      headers: { "idempotency-key": "once" },
    });
    expect(response.status).toBe(201);
    const body = (await response.json()) as { id: string; status: string; createdBy: string };
    expect(body.status).toBe("draft");
    expect(body.createdBy).toBe("agent");

    // The same Idempotency-Key gives the first draft back.
    const again = await call("/posts", {
      bearer: secret,
      method: "POST",
      body: { title: "By an agent" },
      headers: { "idempotency-key": "once" },
    });
    expect(again.status).toBe(200);
    expect(await db().select().from(posts)).toHaveLength(1);

    const rows = await db()
      .select()
      .from(activityEntries)
      .where(eq(activityEntries.action, "post.draft_created"));
    expect(rows[0]?.actorType).toBe("agent_key");
    expect(rows[0]?.actorId).toBe(key.id);
  });

  it("is refused a draft without drafts:write", async () => {
    const { secret } = await newKey(["posts:read"]);
    const response = await call("/posts", {
      bearer: secret,
      method: "POST",
      body: { title: "No" },
    });
    expect(response.status).toBe(403);
    expect(await db().select().from(posts)).toHaveLength(0);
  });

  it("asks to publish and gets 202, and the post stays a draft until a person approves", async () => {
    const cookie = await signIn("owner@example.com", "owner");
    const { secret } = await newKey(["drafts:write", "publish:request", "approvals:read"]);
    const created = await call("/posts", {
      bearer: secret,
      method: "POST",
      body: { title: "Ask me" },
    });
    const id = ((await created.json()) as { id: string }).id;

    const asked = await call(`/posts/${id}/publish`, { bearer: secret, method: "POST" });
    expect(asked.status).toBe(202);
    const approval = ((await asked.json()) as { approval: { id: string; status: string } })
      .approval;
    expect(approval.status).toBe("waiting");
    const again = await call(`/posts/${id}/publish`, { bearer: secret, method: "POST" });
    expect(((await again.json()) as { approval: { id: string } }).approval.id).toBe(approval.id);

    const [before] = await db().select().from(posts).where(eq(posts.id, id));
    expect(before?.status).toBe("draft");

    // The key can read its own request but cannot decide it.
    const own = await call("/approvals", { bearer: secret });
    expect(own.status).toBe(200);
    expect(((await own.json()) as { data: unknown[] }).data).toHaveLength(1);
    for (const verb of ["approve", "reject"]) {
      const response = await call(`/approvals/${approval.id}/${verb}`, {
        bearer: secret,
        method: "POST",
      });
      expect(response.status, verb).toBe(401);
    }
    const [still] = await db().select().from(posts).where(eq(posts.id, id));
    expect(still?.status).toBe("draft");

    const approved = await call(`/approvals/${approval.id}/approve`, { cookie, method: "POST" });
    expect(approved.status).toBe(200);
    const [after] = await db().select().from(posts).where(eq(posts.id, id));
    expect(after?.status).toBe("published");
  });

  it("is refused to publish without publish:request, and no request is made", async () => {
    const cookie = await signIn("owner@example.com", "owner");
    const made = await call("/posts", { cookie, method: "POST", body: { title: "Mine" } });
    const id = ((await made.json()) as { id: string }).id;
    const { secret } = await newKey(["posts:read", "drafts:write", "approvals:read"]);
    const response = await call(`/posts/${id}/publish`, { bearer: secret, method: "POST" });
    expect(response.status).toBe(403);
    expect(await db().select().from(approvalRequests)).toHaveLength(0);
  });

  it("can never take a post down, whatever its scopes", async () => {
    const cookie = await signIn("owner@example.com", "owner");
    const made = await call("/posts", { cookie, method: "POST", body: { title: "Live" } });
    const id = ((await made.json()) as { id: string }).id;
    await call(`/posts/${id}/publish`, { cookie, method: "POST" });
    const { secret } = await newKey([
      "posts:read",
      "drafts:write",
      "publish:request",
      "send:request",
      "approvals:read",
    ]);
    expect((await call(`/posts/${id}/unpublish`, { bearer: secret, method: "POST" })).status).toBe(
      403,
    );
    const [row] = await db().select().from(posts).where(eq(posts.id, id));
    expect(row?.status).toBe("published");
  });

  it("sees only its own approval requests", async () => {
    const cookie = await signIn("owner@example.com", "owner");
    const first = await newKey(["drafts:write", "publish:request", "approvals:read"], "First");
    const second = await newKey(["drafts:write", "publish:request", "approvals:read"], "Second");
    for (const { secret } of [first, second]) {
      const made = await call("/posts", {
        bearer: secret,
        method: "POST",
        body: { title: "Post" },
      });
      const id = ((await made.json()) as { id: string }).id;
      await call(`/posts/${id}/publish`, { bearer: secret, method: "POST" });
    }
    const seen = await call("/approvals", { bearer: first.secret });
    const body = (await seen.json()) as { data: { requestedBy: { id: string } }[] };
    expect(body.data.map((item) => item.requestedBy.id)).toEqual([first.key.id]);
    // The owner sees both.
    const all = await call("/approvals", { cookie });
    expect(((await all.json()) as { data: unknown[] }).data).toHaveLength(2);
  });
});

describe("a key that cannot be used", () => {
  it("gets 401 when it is unknown, revoked or ended", async () => {
    const { key, secret } = await newKey(["posts:read"]);
    expect((await call("/posts", { bearer: secret })).status).toBe(200);
    const ended = await createAgentKey(
      db(),
      owner,
      { name: "Ended", scopes: ["posts:read"], expiresAt: new Date(Date.now() - 3_600_000) },
      new Date(Date.now() - 86_400_000),
    );
    await revokeAgentKey(db(), owner, key.id);
    for (const bearer of [secret, ended.secret, "ap_notarealkeynotarealkeynotarealkeynotreal"]) {
      const response = await call("/posts", { bearer });
      expect(response.status).toBe(401);
      expect(((await response.json()) as { error: { code: string } }).error.code).toBe(
        "not_signed_in",
      );
    }
  });

  it("is judged as a key even when a signed-in owner's cookie comes with it", async () => {
    const cookie = await signIn("owner@example.com", "owner");
    const { secret } = await newKey(["posts:read"]);
    const response = await call("/posts", {
      cookie,
      bearer: secret,
      method: "POST",
      body: { title: "Not allowed" },
    });
    expect(response.status).toBe(403);
    expect(await db().select().from(posts)).toHaveLength(0);
  });

  it("does not fall back to the owner's cookie when the key is bad", async () => {
    const cookie = await signIn("owner@example.com", "owner");
    const response = await call("/posts", {
      cookie,
      bearer: "ap_notarealkeynotarealkeynotarealkeynotreal",
    });
    expect(response.status).toBe(401);
  });

  it("gets 401 on the owner-only routes, even with every scope", async () => {
    const { secret } = await newKey([
      "posts:read",
      "drafts:write",
      "publish:request",
      "approvals:read",
    ]);
    for (const path of ["/activity", "/settings", "/keys"]) {
      expect((await call(path, { bearer: secret })).status, path).toBe(401);
    }
  });
});
