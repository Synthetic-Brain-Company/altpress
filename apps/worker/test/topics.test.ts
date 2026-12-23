import { env } from "cloudflare:test";
import { createAuth } from "@altpress/auth";
import {
  createAgentKey,
  decideApproval,
  readTopicResendId,
  saveEmailSettings,
  saveResendKey,
} from "@altpress/core";
import { createKeyRing } from "@altpress/crypto";
import {
  activityEntries,
  approvalRequests,
  createDb,
  eq,
  issues,
  posts,
  subscribers,
  topics,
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
const RESEND_TOPIC = "b6d24b8e-af0b-4c3c-be0c-359bbd97381e";
const RESEND_KEY = "made-up-resend-key-for-tests";

const testEnv = {
  ...env,
  ENV: "test",
  SITE_URL: BASE_URL,
  BETTER_AUTH_SECRET: AUTH_SECRET,
  MASTER_KEY,
} as unknown as Env;
const db = () => createDb(env.DB);

/** What the fake Resend was asked, and what it will answer. */
let resendCalls: { path: string; body: Record<string, unknown>; auth: string | null }[];
let resendAnswer: { status: number; body: unknown };

const fakeFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = new URL(typeof input === "string" ? input : input.toString());
  resendCalls.push({
    path: url.pathname,
    body: JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>,
    auth: new Headers(init?.headers).get("authorization"),
  });
  return new Response(JSON.stringify(resendAnswer.body), { status: resendAnswer.status });
}) as typeof fetch;

const app = createApp({ settings: { resendFetch: () => fakeFetch } });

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

const call = (path: string, headers: Record<string, string>, method = "GET", body?: unknown) =>
  app.request(
    `${BASE_URL}${path}`,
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

const bearer = (secret: string) => ({ authorization: `Bearer ${secret}` });
const newTopic = { name: "Weekly newsletter", description: "", defaultSubscription: "opt_in" };

async function connectResend() {
  await saveResendKey(db(), RING, owner, RESEND_KEY);
  await saveEmailSettings(db(), RING, owner, {
    fromAddress: "hello@news.example.test",
    segmentId: "seg_made_up_1",
    postalAddress: "1 Example Road\nTown, 12345",
  });
}

let counter = 0;
async function addPost() {
  counter += 1;
  const id = `pst_${String(counter).padStart(24, "0")}`;
  await db()
    .insert(posts)
    .values({
      id,
      kind: "post",
      title: `Post ${counter}`,
      slug: `post-${counter}`,
      content: JSON.stringify({
        type: "doc",
        content: [{ type: "paragraph", content: [{ type: "text", text: "The words of it." }] }],
      }),
      status: "published",
      createdByType: "user",
      createdById: owner.id,
      publishedAt: new Date(),
    });
  return id;
}

async function readyToSend() {
  await connectResend();
  await db().insert(subscribers).values({
    email: "reader@example.test",
    status: "confirmed",
    requestedAt: new Date(),
    confirmedAt: new Date(),
  });
  return await addPost();
}

beforeEach(async () => {
  await resetDatabase();
  counter = 0;
  resendCalls = [];
  resendAnswer = { status: 200, body: { object: "topic", id: RESEND_TOPIC } };
});

describe("POST /api/v1/topics", () => {
  it("makes the topic in Resend, keeps it, and never sends the Resend ID back", async () => {
    await connectResend();
    const cookie = await signIn("owner@example.test", "owner");
    const res = await call("/api/v1/topics", { cookie }, "POST", {
      name: "  Weekly   newsletter ",
      description: "One email a week.",
      defaultSubscription: "opt_out",
    });
    expect(res.status).toBe(201);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = (await res.json()) as Record<string, unknown>;
    expect(Object.keys(body).sort()).toEqual([
      "createdAt",
      "defaultSubscription",
      "description",
      "id",
      "name",
    ]);
    expect(body).toMatchObject({
      name: "Weekly newsletter",
      description: "One email a week.",
      defaultSubscription: "opt_out",
    });
    expect(String(body.id)).toMatch(/^top_[0-9A-Za-z]{24}$/);
    expect(JSON.stringify(body)).not.toContain(RESEND_TOPIC);

    // Exactly one call to Resend, with the saved key, the topic's words and a public topic.
    expect(resendCalls).toEqual([
      {
        path: "/topics",
        auth: `Bearer ${RESEND_KEY}`,
        body: {
          name: "Weekly newsletter",
          description: "One email a week.",
          default_subscription: "opt_out",
          visibility: "public",
        },
      },
    ]);

    // The Resend ID is encrypted at rest and comes back only through the server function.
    const [row] = await db().select().from(topics);
    expect(JSON.stringify(row)).not.toContain(RESEND_TOPIC);
    expect(row?.resendCiphertext).not.toBe(RESEND_TOPIC);
    expect(await readTopicResendId(db(), RING, String(body.id))).toBe(RESEND_TOPIC);
    expect(await readTopicResendId(db(), RING, "top_missing")).toBeNull();

    const log = await db()
      .select()
      .from(activityEntries)
      .where(eq(activityEntries.action, "topic.created"));
    expect(log).toHaveLength(1);
    expect(log[0]?.targetId).toBe(body.id);
    expect(JSON.stringify(log)).not.toContain(RESEND_TOPIC);
  });

  it("refuses a bad name, description or choice before it asks Resend", async () => {
    await connectResend();
    const cookie = await signIn("owner@example.test", "owner");
    const bad: [Record<string, unknown>, string][] = [
      [{ ...newTopic, name: "   " }, "name"],
      [{ ...newTopic, name: "x".repeat(51) }, "name"],
      [{ ...newTopic, name: "Bell\u0007name" }, "name"],
      [{ ...newTopic, description: "y".repeat(201) }, "description"],
      [{ ...newTopic, description: "Two\nlines" }, "description"],
      [{ ...newTopic, defaultSubscription: "always" }, "defaultSubscription"],
    ];
    for (const [body, field] of bad) {
      const res = await call("/api/v1/topics", { cookie }, "POST", body);
      expect(res.status, JSON.stringify(body)).toBe(400);
      expect(((await res.json()) as { error: { field: string } }).error.field).toBe(field);
    }
    expect((await call("/api/v1/topics", { cookie }, "POST", { name: "A" })).status).toBe(400);
    expect(
      (await call("/api/v1/topics", { cookie }, "POST", { ...newTopic, extra: 1 })).status,
    ).toBe(400);
    expect(resendCalls).toEqual([]);
    expect(await db().select().from(topics)).toHaveLength(0);
  });

  it("turns spaces and line breaks in a name into single spaces", async () => {
    await connectResend();
    const cookie = await signIn("owner@example.test", "owner");
    const res = await call("/api/v1/topics", { cookie }, "POST", {
      ...newTopic,
      name: "Two\n\tlines",
    });
    expect(res.status).toBe(201);
    expect(((await res.json()) as { name: string }).name).toBe("Two lines");
  });

  it("accepts a name of exactly 50 characters and a description of exactly 200", async () => {
    await connectResend();
    const cookie = await signIn("owner@example.test", "owner");
    const res = await call("/api/v1/topics", { cookie }, "POST", {
      name: "n".repeat(50),
      description: "d".repeat(200),
      defaultSubscription: "opt_in",
    });
    expect(res.status).toBe(201);
  });

  it("refuses a name that is taken, even in other letters, and does not ask Resend", async () => {
    await connectResend();
    const cookie = await signIn("owner@example.test", "owner");
    expect((await call("/api/v1/topics", { cookie }, "POST", newTopic)).status).toBe(201);
    resendCalls = [];
    const again = await call("/api/v1/topics", { cookie }, "POST", {
      ...newTopic,
      name: "WEEKLY NEWSLETTER",
    });
    expect(again.status).toBe(409);
    expect(((await again.json()) as { error: { field: string } }).error.field).toBe("name");
    expect(resendCalls).toEqual([]);
    expect(await db().select().from(topics)).toHaveLength(1);
  });

  it("stops at 20 topics", async () => {
    await connectResend();
    const cookie = await signIn("owner@example.test", "owner");
    for (let i = 0; i < 20; i += 1) {
      const res = await call("/api/v1/topics", { cookie }, "POST", { ...newTopic, name: `T${i}` });
      expect(res.status).toBe(201);
    }
    resendCalls = [];
    const res = await call("/api/v1/topics", { cookie }, "POST", { ...newTopic, name: "T20" });
    expect(res.status).toBe(409);
    expect(((await res.json()) as { error: { message: string } }).error.message).toContain("20");
    expect(resendCalls).toEqual([]);
  });

  it("says so when Resend is not connected, and saves nothing", async () => {
    const cookie = await signIn("owner@example.test", "owner");
    const res = await call("/api/v1/topics", { cookie }, "POST", newTopic);
    expect(res.status).toBe(422);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe(
      "resend_not_connected",
    );
    expect(resendCalls).toEqual([]);
  });

  it("saves nothing when Resend refuses, and does not try twice", async () => {
    await connectResend();
    const cookie = await signIn("owner@example.test", "owner");
    resendAnswer = { status: 500, body: { message: "down" } };
    const res = await call("/api/v1/topics", { cookie }, "POST", newTopic);
    expect(res.status).toBe(502);
    expect(resendCalls).toHaveLength(1);
    expect(await db().select().from(topics)).toHaveLength(0);
    // An answer with no usable ID is a failure too, and nothing is saved.
    resendAnswer = { status: 200, body: { object: "topic" } };
    expect((await call("/api/v1/topics", { cookie }, "POST", newTopic)).status).toBe(502);
    expect(await db().select().from(topics)).toHaveLength(0);
  });

  it("is for the owner only. An editor, an author, a key and a visitor get no topic", async () => {
    await connectResend();
    const editor = await signIn("editor@example.test", "editor");
    const author = await signIn("author@example.test", "author");
    const agent = await createAgentKey(db(), owner, {
      name: "Writer",
      scopes: ["send:request", "subscribers:read", "drafts:write"],
    });
    expect((await call("/api/v1/topics", { cookie: editor }, "POST", newTopic)).status).toBe(403);
    expect((await call("/api/v1/topics", { cookie: author }, "POST", newTopic)).status).toBe(403);
    expect((await call("/api/v1/topics", bearer(agent.secret), "POST", newTopic)).status).toBe(403);
    expect((await call("/api/v1/topics", {}, "POST", newTopic)).status).toBe(401);
    expect(resendCalls).toEqual([]);
    expect(await db().select().from(topics)).toHaveLength(0);
  });
});

describe("GET /api/v1/topics", () => {
  it("lists the topics, oldest first, for an owner, an editor and a key that may read readers", async () => {
    await addTopic(db(), RING, "First");
    await new Promise((resolve) => setTimeout(resolve, 5));
    await addTopic(db(), RING, "Second");
    const ownerCookie = await signIn("owner@example.test", "owner");
    const editor = await signIn("editor@example.test", "editor");
    const reader = await createAgentKey(db(), owner, {
      name: "Reader",
      scopes: ["subscribers:read"],
    });
    const sender = await createAgentKey(db(), owner, { name: "Sender", scopes: ["send:request"] });
    for (const headers of [
      { cookie: ownerCookie },
      { cookie: editor },
      bearer(reader.secret),
      bearer(sender.secret),
    ]) {
      const res = await call("/api/v1/topics", headers);
      expect(res.status).toBe(200);
      const body = (await res.json()) as { data: { name: string }[] };
      expect(body.data.map((item) => item.name)).toEqual(["First", "Second"]);
      expect(JSON.stringify(body)).not.toContain("topic_made_up_1");
    }
  });

  it("refuses an author, a key with no useful scope, and a visitor", async () => {
    await addTopic(db(), RING);
    const author = await signIn("author@example.test", "author");
    const drafts = await createAgentKey(db(), owner, { name: "Drafts", scopes: ["drafts:write"] });
    expect((await call("/api/v1/topics", { cookie: author })).status).toBe(403);
    expect((await call("/api/v1/topics", bearer(drafts.secret))).status).toBe(403);
    expect((await call("/api/v1/topics", {})).status).toBe(401);
  });
});

describe("POST /api/v1/issues and the topic", () => {
  it("is refused with a plain sentence when the site has no topic", async () => {
    const postId = await readyToSend();
    const cookie = await signIn("owner@example.test", "owner");
    const res = await call("/api/v1/issues", { cookie }, "POST", { postId });
    expect(res.status).toBe(409);
    expect(((await res.json()) as { error: { message: string } }).error.message).toBe(
      "Add a topic in Settings, Email sending, first. Every email goes to one topic.",
    );
    expect(await db().select().from(issues)).toHaveLength(0);
  });

  it("uses the only topic when none is named, so an older script keeps working", async () => {
    const postId = await readyToSend();
    const topicId = await addTopic(db(), RING);
    const cookie = await signIn("owner@example.test", "owner");
    const res = await call("/api/v1/issues", { cookie }, "POST", { postId });
    expect(res.status).toBe(201);
    const [row] = await db().select().from(issues);
    expect(row?.topicId).toBe(topicId);
  });

  it("asks the caller to choose when there are several, and takes the named one", async () => {
    const postId = await readyToSend();
    const first = await addTopic(db(), RING, "First");
    const second = await addTopic(db(), RING, "Second");
    const cookie = await signIn("owner@example.test", "owner");
    const none = await call("/api/v1/issues", { cookie }, "POST", { postId });
    expect(none.status).toBe(400);
    expect(((await none.json()) as { error: { field: string } }).error.field).toBe("topicId");
    const unknown = await call("/api/v1/issues", { cookie }, "POST", {
      postId,
      topicId: "top_madeUpMadeUpMadeUp0000",
    });
    expect(unknown.status).toBe(400);
    expect(((await unknown.json()) as { error: { message: string } }).error.message).toBe(
      "No topic has this ID.",
    );
    expect(await db().select().from(issues)).toHaveLength(0);
    const ok = await call("/api/v1/issues", { cookie }, "POST", { postId, topicId: second });
    expect(ok.status).toBe(201);
    const [row] = await db().select().from(issues);
    expect(row?.topicId).toBe(second);
    expect(row?.topicId).not.toBe(first);
    const [entry] = await db()
      .select()
      .from(activityEntries)
      .where(eq(activityEntries.action, "issue.queued"));
    expect(entry?.details).toContain(second);
  });

  it("carries a key's topic through the approval to the issue", async () => {
    const postId = await readyToSend();
    await addTopic(db(), RING, "First");
    const second = await addTopic(db(), RING, "Second");
    const agent = await createAgentKey(db(), owner, { name: "Writer", scopes: ["send:request"] });
    const headers = bearer(agent.secret);
    // With two topics, the key must name one.
    expect((await call("/api/v1/issues", headers, "POST", { postId })).status).toBe(400);
    const asked = await call("/api/v1/issues", headers, "POST", { postId, topicId: second });
    expect(asked.status).toBe(202);
    expect(await db().select().from(issues)).toHaveLength(0);
    const [request] = await db().select().from(approvalRequests);
    expect(request?.topicId).toBe(second);
    await decideApproval(db(), owner, String(request?.id), "approved");
    const [row] = await db().select().from(issues);
    expect(row?.topicId).toBe(second);
    expect(row?.requestedByType).toBe("agent_key");
  });

  it("gives an old waiting request the only topic when a person approves it", async () => {
    const postId = await readyToSend();
    const only = await addTopic(db(), RING);
    const agent = await createAgentKey(db(), owner, { name: "Writer", scopes: ["send:request"] });
    await call("/api/v1/issues", bearer(agent.secret), "POST", { postId });
    // A request made before topics existed has no topic.
    await db().update(approvalRequests).set({ topicId: null });
    const [request] = await db().select().from(approvalRequests);
    await decideApproval(db(), owner, String(request?.id), "approved");
    const [row] = await db().select().from(issues);
    expect(row?.topicId).toBe(only);
  });

  it("does not approve an old request when the choice is no longer clear", async () => {
    const postId = await readyToSend();
    await addTopic(db(), RING, "First");
    const agent = await createAgentKey(db(), owner, { name: "Writer", scopes: ["send:request"] });
    await call("/api/v1/issues", bearer(agent.secret), "POST", { postId });
    await addTopic(db(), RING, "Second");
    await db().update(approvalRequests).set({ topicId: null });
    const [request] = await db().select().from(approvalRequests);
    await expect(decideApproval(db(), owner, String(request?.id), "approved")).rejects.toThrow(
      "Choose a topic",
    );
    // Still waiting: nothing was decided and nothing was queued.
    const [after] = await db().select().from(approvalRequests);
    expect(after?.status).toBe("waiting");
    expect(await db().select().from(issues)).toHaveLength(0);
  });
});
