import { env } from "cloudflare:test";
import { createAuth } from "@altpress/auth";
import {
  createAgentKey,
  listIssues,
  saveEmailSettings,
  saveResendKey,
  sendIssue,
} from "@altpress/core";
import { createKeyRing } from "@altpress/crypto";
import {
  activityEntries,
  approvalRequests,
  createDb,
  eq,
  issues,
  posts,
  settings,
  subscribers,
  user,
} from "@altpress/db";
import { createTestOutbox } from "@altpress/email";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { resetDatabase } from "./migrate";
import { addTopic } from "./topic";

const BASE_URL = "http://localhost:8787";
const AUTH_SECRET = "made-up-test-secret-that-is-long-enough-123456";
const MASTER_KEY = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
const RING = createKeyRing([{ version: 1, key: MASTER_KEY }]);
const owner = { type: "user", id: "usr_00000000000000000000000a", role: "owner" } as const;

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

const call = (
  path: string,
  headers: Record<string, string>,
  method = "GET",
  body?: unknown,
  base = "/api/v1/issues",
) =>
  app.request(
    `${BASE_URL}${base}${path}`,
    {
      method,
      headers: {
        ...(body === undefined ? {} : { "content-type": "application/json" }),
        ...headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    },
    testEnv,
  );

async function connectResend() {
  await saveResendKey(db(), RING, owner, "re_madeUpKeyForTests123");
  await saveEmailSettings(db(), RING, owner, {
    fromName: "Small Print",
    fromAddress: "hello@news.example.test",
    segmentId: "seg_made_up_1",
    postalAddress: "1 Example Road\nTown, 12345",
  });
  await addTopic(db(), RING);
}

let counter = 0;
async function addPost(
  status: "draft" | "published" = "published",
  kind: "post" | "page" = "post",
) {
  counter += 1;
  const id = `pst_${String(counter).padStart(24, "0")}`;
  await db()
    .insert(posts)
    .values({
      id,
      kind,
      title: `Post ${counter}`,
      slug: `post-${counter}`,
      content: JSON.stringify({
        type: "doc",
        content: [{ type: "paragraph", content: [{ type: "text", text: "The words of it." }] }],
      }),
      status,
      createdByType: "user",
      createdById: owner.id,
      publishedAt: status === "published" ? new Date() : null,
    });
  return id;
}

async function addReaders(count: number, status = "confirmed") {
  for (let i = 0; i < count; i += 1) {
    await db()
      .insert(subscribers)
      .values({
        email: `${status}${i}@example.test`,
        status: status as "confirmed",
        requestedAt: new Date(),
        confirmedAt: new Date(),
      });
  }
}

/** A ready site: Resend connected, two confirmed readers, one live post. */
async function ready() {
  await connectResend();
  await addReaders(2);
  return await addPost();
}

async function issueRows() {
  return await db().select().from(issues);
}

beforeEach(async () => {
  await resetDatabase();
  counter = 0;
});

describe("POST /api/v1/issues by a person", () => {
  it("queues the send and logs it, and sends no mail", async () => {
    const postId = await ready();
    const cookie = await signIn("owner@example.test", "owner");
    const res = await call("", { cookie }, "POST", { postId });
    expect(res.status).toBe(201);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = (await res.json()) as Record<string, unknown>;
    expect(Object.keys(body).sort()).toEqual(
      [
        "createdAt",
        "failure",
        "id",
        "postId",
        "postTitle",
        "recipientCount",
        "scheduledFor",
        "sentAt",
        "status",
      ].sort(),
    );
    expect(body).toMatchObject({
      postId,
      postTitle: "Post 1",
      status: "queued",
      scheduledFor: null,
    });
    expect(String(body.id)).toMatch(/^iss_[0-9A-Za-z]{24}$/);

    const rows = await issueRows();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ requestedByType: "user", approvalId: null });
    const log = await db()
      .select()
      .from(activityEntries)
      .where(eq(activityEntries.action, "issue.queued"));
    expect(log).toHaveLength(1);
    expect(log[0]?.targetId).toBe(rows[0]?.id);
    expect(JSON.stringify(log[0]?.details)).not.toContain("@");
  });

  it("lets an editor send, and refuses an author and a signed-out caller", async () => {
    const postId = await ready();
    const editor = await signIn("editor@example.test", "editor");
    const author = await signIn("author@example.test", "author");
    expect((await call("", { cookie: author }, "POST", { postId })).status).toBe(403);
    expect((await call("", {}, "POST", { postId })).status).toBe(401);
    expect(await issueRows()).toHaveLength(0);
    expect((await call("", { cookie: editor }, "POST", { postId })).status).toBe(201);
  });

  it("tells an author nothing about the site: refused before any check of the post or Resend", async () => {
    const author = await signIn("author@example.test", "author");
    for (const postId of ["pst_doesnotexist", await addPost("draft")]) {
      const res = await call("", { cookie: author }, "POST", { postId });
      expect(res.status, postId).toBe(403);
    }
  });

  it("stores the time when one is given", async () => {
    const postId = await ready();
    const cookie = await signIn("owner@example.test", "owner");
    const at = new Date(Date.now() + 3_600_000).toISOString();
    const res = await call("", { cookie }, "POST", { postId, scheduledAt: at });
    expect(res.status).toBe(201);
    expect(((await res.json()) as { scheduledFor: string }).scheduledFor).toBe(at);
  });

  it("refuses a time in the past, a bad time and a body with other fields", async () => {
    const postId = await ready();
    const cookie = await signIn("owner@example.test", "owner");
    const past = new Date(Date.now() - 60_000).toISOString();
    for (const body of [
      { postId, scheduledAt: past },
      { postId, scheduledAt: "tomorrow-ish" },
      { postId, extra: true },
      { postId: "" },
      {},
    ]) {
      const res = await call("", { cookie }, "POST", body);
      expect(res.status, JSON.stringify(body)).toBe(400);
      expect(((await res.json()) as { error: { code: string } }).error.code).toBe("invalid_input");
    }
    expect((await call("", { cookie }, "POST")).status).toBe(400);
    expect(await issueRows()).toHaveLength(0);
  });

  it("emails a post once: the second ask is a conflict", async () => {
    const postId = await ready();
    const cookie = await signIn("owner@example.test", "owner");
    expect((await call("", { cookie }, "POST", { postId })).status).toBe(201);
    const again = await call("", { cookie }, "POST", { postId });
    expect(again.status).toBe(409);
    expect(((await again.json()) as { error: { code: string } }).error.code).toBe("conflict");
    expect(await issueRows()).toHaveLength(1);
  });

  it("gives back the same issue for the same Idempotency-Key", async () => {
    const postId = await ready();
    const cookie = await signIn("owner@example.test", "owner");
    const headers = { cookie, "idempotency-key": "retry-1" };
    const first = (await (await call("", headers, "POST", { postId })).json()) as { id: string };
    const second = await call("", headers, "POST", { postId });
    expect(second.status).toBe(201);
    expect(((await second.json()) as { id: string }).id).toBe(first.id);
    expect(await issueRows()).toHaveLength(1);
    const bad = await call("", { cookie, "idempotency-key": "x".repeat(201) }, "POST", { postId });
    expect(bad.status).toBe(400);
    const empty = await call("", { cookie, "idempotency-key": "" }, "POST", { postId });
    expect(empty.status).toBe(400);
  });

  it("does not hand one person's issue to another person who uses the same key", async () => {
    const postId = await ready();
    const first = await signIn("owner@example.test", "owner");
    const second = await signIn("editor@example.test", "editor");
    expect(
      (await call("", { cookie: first, "idempotency-key": "same" }, "POST", { postId })).status,
    ).toBe(201);
    const res = await call("", { cookie: second, "idempotency-key": "same" }, "POST", { postId });
    expect(res.status).toBe(409);
    expect(await issueRows()).toHaveLength(1);
  });

  it("refuses a key with a control character, at the service layer", async () => {
    const postId = await ready();
    await expect(
      sendIssue(db(), RING, owner, postId, { idempotencyKey: "a\u0001b" }),
    ).rejects.toMatchObject({ code: "invalid_input" });
  });

  it("makes one issue when two asks arrive together", async () => {
    const postId = await ready();
    const cookie = await signIn("owner@example.test", "owner");
    const results = await Promise.all([
      call("", { cookie }, "POST", { postId }),
      call("", { cookie }, "POST", { postId }),
    ]);
    expect(results.map((res) => res.status).sort()).toEqual([201, 409]);
    expect(await issueRows()).toHaveLength(1);
  });

  it("refuses when Resend is not connected, naming what to do", async () => {
    await addReaders(1);
    const postId = await addPost();
    const cookie = await signIn("owner@example.test", "owner");
    const res = await call("", { cookie }, "POST", { postId });
    expect(res.status).toBe(409);
    expect(((await res.json()) as { error: { message: string } }).error.message).toContain(
      "Settings, Email sending",
    );
    await saveResendKey(db(), RING, owner, "re_madeUpKeyForTests123");
    expect((await call("", { cookie }, "POST", { postId })).status).toBe(409);
  });

  it("needs the key, the sender address and the segment, each one", async () => {
    await addReaders(1);
    const postId = await addPost();
    const cookie = await signIn("owner@example.test", "owner");
    await addTopic(db(), RING);
    await saveResendKey(db(), RING, owner, "re_madeUpKeyForTests123");
    await saveEmailSettings(db(), RING, owner, { fromAddress: "hello@news.example.test" });
    expect((await call("", { cookie }, "POST", { postId })).status).toBe(409);
    await db().delete(settings);
    await saveEmailSettings(db(), RING, owner, { segmentId: "seg_made_up_1" });
    expect((await call("", { cookie }, "POST", { postId })).status).toBe(409);
    await saveEmailSettings(db(), RING, owner, {
      fromAddress: "hello@news.example.test",
      postalAddress: "1 Example Road\nTown, 12345",
    });
    expect((await call("", { cookie }, "POST", { postId })).status).toBe(201);
  });

  it("refuses a post that is not live, a post that does not exist, a page and a deleted post", async () => {
    await connectResend();
    await addReaders(1);
    const cookie = await signIn("owner@example.test", "owner");
    const draft = await addPost("draft");
    const page = await addPost("published", "page");
    const gone = await addPost();
    await db().update(posts).set({ deletedAt: new Date() }).where(eq(posts.id, gone));
    const draftRes = await call("", { cookie }, "POST", { postId: draft });
    expect(draftRes.status).toBe(409);
    expect(((await draftRes.json()) as { error: { message: string } }).error.message).toContain(
      "Publish this post first",
    );
    for (const postId of [page, gone, "pst_doesnotexist"]) {
      expect((await call("", { cookie }, "POST", { postId })).status, postId).toBe(404);
    }
    expect(await issueRows()).toHaveLength(0);
  });

  it("refuses when no reader has confirmed, even if others are waiting", async () => {
    await connectResend();
    await addReaders(3, "pending");
    await addReaders(1, "unsubscribed");
    const postId = await addPost();
    const cookie = await signIn("owner@example.test", "owner");
    const res = await call("", { cookie }, "POST", { postId });
    expect(res.status).toBe(409);
    expect(((await res.json()) as { error: { message: string } }).error.message).toContain(
      "nobody to email",
    );
  });
});

describe("POST /api/v1/issues by a key", () => {
  it("only asks. Nothing is queued until a person approves", async () => {
    const postId = await ready();
    const agent = await createAgentKey(db(), owner, { name: "Writer", scopes: ["send:request"] });
    const res = await call("", { authorization: `Bearer ${agent.secret}` }, "POST", { postId });
    expect(res.status).toBe(202);
    const body = (await res.json()) as { approval: { id: string; status: string } };
    expect(body.approval.status).toBe("waiting");
    expect(body.approval.id).toMatch(/^apr_/);
    expect(await issueRows()).toHaveLength(0);
    const [request] = await db().select().from(approvalRequests);
    expect(request).toMatchObject({
      kind: "issues.send",
      status: "waiting",
      targetType: "post",
      targetId: postId,
      requestedByType: "agent_key",
    });
    expect(request?.willHappen).toBe('Email "Post 1" to 2 confirmed readers.');
    expect(request?.preview).toContain("The words of it.");
  });

  it("says reader in the singular for one reader, and when the time is set", async () => {
    await connectResend();
    await addReaders(1);
    const postId = await addPost();
    const agent = await createAgentKey(db(), owner, { name: "Writer", scopes: ["send:request"] });
    const at = new Date(Math.floor((Date.now() + 30 * 86_400_000) / 1000) * 1000);
    await call("", { authorization: `Bearer ${agent.secret}` }, "POST", {
      postId,
      scheduledAt: at.toISOString(),
    });
    const [request] = await db().select().from(approvalRequests);
    expect(request?.willHappen).toBe(
      `Email "Post 1" to 1 confirmed reader on ${at.toUTCString()}.`,
    );
    expect(request?.scheduledFor?.getTime()).toBe(at.getTime());
  });

  it("gives back the same request when it asks twice", async () => {
    const postId = await ready();
    const agent = await createAgentKey(db(), owner, { name: "Writer", scopes: ["send:request"] });
    const headers = { authorization: `Bearer ${agent.secret}` };
    const first = (await (await call("", headers, "POST", { postId })).json()) as {
      approval: { id: string };
    };
    const second = (await (await call("", headers, "POST", { postId })).json()) as {
      approval: { id: string };
    };
    expect(second.approval.id).toBe(first.approval.id);
    expect(await db().select().from(approvalRequests)).toHaveLength(1);
  });

  it("refuses a key without send:request, and a key cannot approve its own request", async () => {
    const postId = await ready();
    const other = await createAgentKey(db(), owner, {
      name: "Other",
      scopes: ["publish:request", "drafts:write"],
    });
    const agent = await createAgentKey(db(), owner, { name: "Writer", scopes: ["send:request"] });
    expect(
      (await call("", { authorization: `Bearer ${other.secret}` }, "POST", { postId })).status,
    ).toBe(403);
    const asked = (await (
      await call("", { authorization: `Bearer ${agent.secret}` }, "POST", { postId })
    ).json()) as { approval: { id: string } };
    const approve = await call(
      `/${asked.approval.id}/approve`,
      { authorization: `Bearer ${agent.secret}` },
      "POST",
      {},
      "/api/v1/approvals",
    );
    expect(approve.status).toBe(401);
    expect(await issueRows()).toHaveLength(0);
  });

  it("refuses to ask for a post that could not be sent, before it makes a request", async () => {
    await connectResend();
    const postId = await addPost();
    const agent = await createAgentKey(db(), owner, { name: "Writer", scopes: ["send:request"] });
    const res = await call("", { authorization: `Bearer ${agent.secret}` }, "POST", { postId });
    expect(res.status).toBe(409);
    expect(await db().select().from(approvalRequests)).toHaveLength(0);
  });
});

describe("approving a request to send", () => {
  async function ask(postId: string, extra: Record<string, unknown> = {}) {
    const agent = await createAgentKey(db(), owner, { name: "Writer", scopes: ["send:request"] });
    const res = await call("", { authorization: `Bearer ${agent.secret}` }, "POST", {
      postId,
      ...extra,
    });
    return { agent, id: ((await res.json()) as { approval: { id: string } }).approval.id };
  }
  const decide = (cookie: string, id: string, verb: "approve" | "reject") =>
    call(`/${id}/${verb}`, { cookie }, "POST", {}, "/api/v1/approvals");

  it("queues the issue for the key that asked, logged under the person who approved", async () => {
    const postId = await ready();
    const person = await signIn("owner@example.test", "owner");
    const { agent, id } = await ask(postId);
    const res = await decide(person, id, "approve");
    expect(res.status).toBe(200);
    const [row] = await issueRows();
    expect(row).toMatchObject({
      postId,
      status: "queued",
      requestedByType: "agent_key",
      requestedById: agent.key.id,
      approvalId: id,
      scheduledFor: null,
    });
    const [log] = await db()
      .select()
      .from(activityEntries)
      .where(eq(activityEntries.action, "issue.queued"));
    expect(log?.actorType).toBe("user");
    expect(log?.actorId).not.toBe(agent.key.id);
    expect(JSON.stringify(log?.details)).toContain(id);
  });

  it("keeps a future time, and sends at once when the time has passed", async () => {
    const postId = await ready();
    const person = await signIn("owner@example.test", "owner");
    const at = new Date(Date.now() + 3_600_000);
    const first = await ask(postId, { scheduledAt: at.toISOString() });
    await decide(person, first.id, "approve");
    expect((await issueRows())[0]?.scheduledFor?.getTime()).toBe(at.getTime());

    const second = await addPost();
    const late = await ask(second, { scheduledAt: new Date(Date.now() + 2_000).toISOString() });
    await db()
      .update(approvalRequests)
      .set({ scheduledFor: new Date(Date.now() - 1000) })
      .where(eq(approvalRequests.id, late.id));
    await decide(person, late.id, "approve");
    const rows = await issueRows();
    expect(rows.find((row) => row.postId === second)?.scheduledFor).toBeNull();
  });

  it("queues nothing when the request is rejected", async () => {
    const postId = await ready();
    const person = await signIn("owner@example.test", "owner");
    const { id } = await ask(postId);
    expect((await decide(person, id, "reject")).status).toBe(200);
    expect(await issueRows()).toHaveLength(0);
  });

  it("refuses to approve a send that could not happen, and leaves the request open", async () => {
    const postId = await ready();
    const person = await signIn("owner@example.test", "owner");
    const { id } = await ask(postId);
    await db().update(posts).set({ status: "draft" }).where(eq(posts.id, postId));
    const res = await decide(person, id, "approve");
    expect(res.status).toBe(409);
    expect(await issueRows()).toHaveLength(0);
    const [request] = await db().select().from(approvalRequests).where(eq(approvalRequests.id, id));
    expect(request?.status).toBe("waiting");
  });

  it("refuses to approve when the post was emailed in the meantime", async () => {
    const postId = await ready();
    const person = await signIn("owner@example.test", "owner");
    const { id } = await ask(postId);
    expect((await call("", { cookie: person }, "POST", { postId })).status).toBe(201);
    expect((await decide(person, id, "approve")).status).toBe(409);
    expect(await issueRows()).toHaveLength(1);
    const [request] = await db().select().from(approvalRequests).where(eq(approvalRequests.id, id));
    expect(request?.status).toBe("waiting");
  });

  it("closes the request when the post is edited or deleted, so nobody approves old words", async () => {
    const postId = await ready();
    const person = await signIn("owner@example.test", "owner");
    const first = await ask(postId);
    const edit = await call(
      `/${postId}`,
      { cookie: person },
      "PATCH",
      { title: "A new title" },
      "/api/v1/posts",
    );
    expect(edit.status).toBe(200);
    expect((await decide(person, first.id, "approve")).status).toBe(409);

    const second = await ask(postId);
    const del = await call(`/${postId}`, { cookie: person }, "DELETE", undefined, "/api/v1/posts");
    expect(del.status).toBeLessThan(300);
    expect((await decide(person, second.id, "approve")).status).toBe(409);
    const rows = await db().select().from(approvalRequests);
    expect(rows.map((row) => row.status)).toEqual(["rejected", "rejected"]);
    expect(await issueRows()).toHaveLength(0);
  });
});

describe("GET /api/v1/issues", () => {
  it("lists issues newest first with the post title, and pages once through", async () => {
    await connectResend();
    await addReaders(1);
    const ids: string[] = [];
    for (let i = 0; i < 5; i += 1) {
      const postId = await addPost();
      ids.push(postId);
      await db()
        .insert(issues)
        .values({
          postId,
          requestedByType: "user",
          requestedById: owner.id,
          createdAt: new Date(Date.now() - 100_000 + i * 1000),
        });
    }
    const cookie = await signIn("editor@example.test", "editor");
    const seen: string[] = [];
    let cursor: string | null = null;
    let pages = 0;
    do {
      const res: Response = await call(`?limit=2${cursor ? `&cursor=${cursor}` : ""}`, { cookie });
      expect(res.status).toBe(200);
      const body = (await res.json()) as {
        data: { postId: string; postTitle: string; status: string }[];
        nextCursor: string | null;
      };
      seen.push(...body.data.map((row) => row.postId));
      expect(body.data.every((row) => row.postTitle.startsWith("Post "))).toBe(true);
      cursor = body.nextCursor;
      pages += 1;
    } while (cursor && pages < 10);
    expect(pages).toBe(3);
    expect(seen).toEqual([...ids].reverse());
  });

  it("is empty at first, and refuses bad queries, an author, a key without posts:read and a visitor", async () => {
    const cookie = await signIn("owner@example.test", "owner");
    const author = await signIn("author@example.test", "author");
    const empty = await call("", { cookie });
    expect(await empty.json()).toEqual({ data: [], nextCursor: null });
    expect((await call("?limit=0", { cookie })).status).toBe(400);
    expect((await call("?limit=101", { cookie })).status).toBe(400);
    expect((await call("", { cookie: author })).status).toBe(403);
    expect((await call("", {})).status).toBe(401);
    const sender = await createAgentKey(db(), owner, { name: "S", scopes: ["send:request"] });
    expect((await call("", { authorization: `Bearer ${sender.secret}` })).status).toBe(403);
    const reader = await createAgentKey(db(), owner, { name: "R", scopes: ["posts:read"] });
    expect((await call("", { authorization: `Bearer ${reader.secret}` })).status).toBe(200);
  });
});

describe("the service layer, which has the last word", () => {
  it("refuses the system and a reader, and queues nothing", async () => {
    const postId = await ready();
    await expect(sendIssue(db(), RING, { type: "system" }, postId)).rejects.toMatchObject({
      code: "not_allowed",
    });
    await expect(
      sendIssue(db(), RING, { type: "user", id: "usr_x", role: "reader" }, postId),
    ).rejects.toMatchObject({ code: "not_allowed" });
    expect(await issueRows()).toHaveLength(0);
  });

  it("keeps the page size between 1 and 100, whatever the caller asks", async () => {
    for (let i = 0; i < 101; i += 1) {
      const postId = await addPost();
      await db()
        .insert(issues)
        .values({ postId, requestedByType: "user", requestedById: owner.id });
    }
    expect((await listIssues(db(), owner, { limit: 0 })).items).toHaveLength(1);
    expect((await listIssues(db(), owner, { limit: 500 })).items).toHaveLength(100);
    expect((await listIssues(db(), owner, { limit: 2.9 })).items).toHaveLength(2);
    await expect(listIssues(db(), owner, { cursor: "not-a-cursor" })).rejects.toMatchObject({
      code: "invalid_input",
    });
  });
});
