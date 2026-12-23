import { env } from "cloudflare:test";
import { createAuth } from "@altpress/auth";
import {
  createAgentKey,
  failIssue,
  finishIssue,
  issueForApproval,
  listStaleIssues,
  markIssueSending,
  readBroadcastId,
  STALE_AFTER_MS,
  saveBroadcastId,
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
  user,
} from "@altpress/db";
import { createTestOutbox } from "@altpress/email";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { startSendWorkflow, startStaleSends } from "../src/send-start";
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

/** A stand-in for the execution context. It records the send runs that are started. */
function fakeContext(fail = false) {
  const started: { id: string; params: { issueId: string } }[] = [];
  const ctx = {
    waitUntil() {},
    passThroughOnException() {},
    exports: {
      SendIssue: {
        async create(options: { id: string; params: { issueId: string } }) {
          if (fail) throw new Error("already exists");
          started.push(options);
          return {};
        },
      },
    },
  };
  return { ctx: ctx as unknown as ExecutionContext, started };
}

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

function post(
  path: string,
  headers: Record<string, string>,
  body: unknown,
  ctx?: ExecutionContext,
) {
  return app.request(
    `${BASE_URL}${path}`,
    {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify(body),
    },
    testEnv,
    ctx,
  );
}

let counter = 0;
async function addPost() {
  counter += 1;
  const id = `pst_${String(counter).padStart(24, "0")}`;
  await db()
    .insert(posts)
    .values({
      id,
      title: `Post ${counter}`,
      slug: `post-${counter}`,
      content: JSON.stringify({ type: "doc", content: [] }),
      status: "published",
      createdByType: "user",
      createdById: owner.id,
      publishedAt: new Date(),
    });
  return id;
}

async function ready() {
  await saveResendKey(db(), RING, owner, "re_madeUpKeyForTests123");
  await saveEmailSettings(db(), RING, owner, {
    fromAddress: "hello@news.example.test",
    segmentId: "seg_made_up_1",
    postalAddress: "1 Example Road\nTown, 12345",
  });
  await addTopic(db(), RING);
  await db().insert(subscribers).values({
    email: "reader@example.test",
    status: "confirmed",
    requestedAt: new Date(),
    confirmedAt: new Date(),
  });
  return await addPost();
}

async function addIssue(extra: Partial<typeof issues.$inferInsert> = {}) {
  const [row] = await db()
    .insert(issues)
    .values({ postId: await addPost(), requestedByType: "user", requestedById: owner.id, ...extra })
    .returning();
  return (row as typeof issues.$inferSelect).id;
}

beforeEach(async () => {
  await resetDatabase();
  counter = 0;
});

describe("starting a send run", () => {
  it("starts one run for the issue, named after the issue, when a person queues it", async () => {
    const postId = await ready();
    const cookie = await signIn("owner@example.test", "owner");
    const { ctx, started } = fakeContext();
    const res = await post("/api/v1/issues", { cookie }, { postId }, ctx);
    expect(res.status).toBe(201);
    const { id } = (await res.json()) as { id: string };
    expect(started).toEqual([{ id, params: { issueId: id } }]);
  });

  it("starts no run when a key only asks, and one when a person approves", async () => {
    const postId = await ready();
    const person = await signIn("owner@example.test", "owner");
    const agent = await createAgentKey(db(), owner, { name: "Writer", scopes: ["send:request"] });
    const { ctx, started } = fakeContext();
    const asked = await post(
      "/api/v1/issues",
      { authorization: `Bearer ${agent.secret}` },
      { postId },
      ctx,
    );
    expect(asked.status).toBe(202);
    expect(started).toEqual([]);
    const { approval } = (await asked.json()) as { approval: { id: string } };
    const approved = await post(
      `/api/v1/approvals/${approval.id}/approve`,
      { cookie: person },
      {},
      ctx,
    );
    expect(approved.status).toBe(200);
    const [row] = await db().select().from(issues);
    expect(started).toEqual([{ id: row?.id, params: { issueId: row?.id } }]);
  });

  it("starts no run when a request is rejected, or for another kind of approval", async () => {
    const postId = await ready();
    const person = await signIn("owner@example.test", "owner");
    const agent = await createAgentKey(db(), owner, {
      name: "Writer",
      scopes: ["send:request", "publish:request"],
    });
    const { ctx, started } = fakeContext();
    const asked = (await (
      await post("/api/v1/issues", { authorization: `Bearer ${agent.secret}` }, { postId }, ctx)
    ).json()) as { approval: { id: string } };
    expect(
      (await post(`/api/v1/approvals/${asked.approval.id}/reject`, { cookie: person }, {}, ctx))
        .status,
    ).toBe(200);
    const draft = await addPost();
    await db().update(posts).set({ status: "draft" }).where(eq(posts.id, draft));
    const publish = (await (
      await post(
        `/api/v1/posts/${draft}/publish`,
        { authorization: `Bearer ${agent.secret}` },
        {},
        ctx,
      )
    ).json()) as { approval: { id: string } };
    expect(
      (await post(`/api/v1/approvals/${publish.approval.id}/approve`, { cookie: person }, {}, ctx))
        .status,
    ).toBe(200);
    expect(started).toEqual([]);
  });

  it("still queues the issue when the run cannot start, because the clock will start it", async () => {
    const postId = await ready();
    const cookie = await signIn("owner@example.test", "owner");
    const { ctx } = fakeContext(true);
    const res = await post("/api/v1/issues", { cookie }, { postId }, ctx);
    expect(res.status).toBe(201);
    expect(await db().select().from(issues)).toHaveLength(1);
  });

  it("does not fail when there is no workflow at all, as in a plain test", async () => {
    await expect(startSendWorkflow(() => ({}), "iss_x")).resolves.toBeUndefined();
    await expect(
      startSendWorkflow(() => {
        throw new Error("no context");
      }, "iss_x"),
    ).resolves.toBeUndefined();
  });
});

describe("the 5-minute clock", () => {
  it("starts a run for a queued issue that waited too long, and only that one", async () => {
    const now = new Date();
    const old = await addIssue({ createdAt: new Date(now.getTime() - STALE_AFTER_MS - 1000) });
    await addIssue({ createdAt: new Date(now.getTime() - STALE_AFTER_MS + 60_000) });
    await addIssue({ createdAt: new Date(now.getTime() - 3 * STALE_AFTER_MS), status: "sending" });
    await addIssue({ createdAt: new Date(now.getTime() - 3 * STALE_AFTER_MS), status: "sent" });
    await addIssue({ createdAt: new Date(now.getTime() - 3 * STALE_AFTER_MS), status: "failed" });
    expect(await listStaleIssues(db(), now)).toEqual([old]);
    const { ctx, started } = fakeContext();
    await startStaleSends(db(), () => ctx, now);
    expect(started).toEqual([{ id: old, params: { issueId: old } }]);
  });

  it("looks at no more than 20 issues in one run", async () => {
    const old = new Date(Date.now() - 2 * STALE_AFTER_MS);
    for (let i = 0; i < 22; i += 1) await addIssue({ createdAt: old });
    expect(await listStaleIssues(db())).toHaveLength(20);
  });
});

describe("the records of a send", () => {
  it("never moves a finished issue", async () => {
    const sent = await addIssue({ status: "sent" });
    const failed = await addIssue({ status: "failed" });
    await failIssue(db(), sent, "late news");
    await finishIssue(db(), failed);
    const rows = await db().select().from(issues);
    expect(rows.find((row) => row.id === sent)).toMatchObject({ status: "sent", failure: "" });
    expect(rows.find((row) => row.id === failed)).toMatchObject({ status: "failed", sentAt: null });
    expect(await db().select().from(activityEntries)).toHaveLength(0);
  });

  it("marks only a queued issue as sending", async () => {
    const queued = await addIssue();
    const sent = await addIssue({ status: "sent" });
    const failed = await addIssue({ status: "failed" });
    for (const id of [queued, sent, failed]) await markIssueSending(db(), id);
    const rows = await db().select().from(issues);
    expect(rows.map((row) => [row.id, row.status]).sort()).toEqual(
      [
        [queued, "sending"],
        [sent, "sent"],
        [failed, "failed"],
      ].sort(),
    );
  });

  it("keeps a failure to one short line of plain words", async () => {
    const id = await addIssue();
    await failIssue(db(), id, `  Too\n\n   many   lines ${"x".repeat(400)}`);
    const [row] = await db().select().from(issues).where(eq(issues.id, id));
    expect(row?.failure.startsWith("Too many lines x")).toBe(true);
    expect(row?.failure).toHaveLength(300);
  });

  it("saves the broadcast ID once, and a second save changes nothing", async () => {
    const id = await addIssue();
    await saveBroadcastId(db(), RING, id, "first_id");
    await saveBroadcastId(db(), RING, id, "second_id");
    expect(await readBroadcastId(db(), RING, id)).toBe("first_id");
    expect(await readBroadcastId(db(), RING, "iss_doesnotexist")).toBeNull();
  });

  it("finds the issue that an approval made, and none for another approval", async () => {
    const postId = await ready();
    const cookie = await signIn("owner@example.test", "owner");
    const agent = await createAgentKey(db(), owner, { name: "Writer", scopes: ["send:request"] });
    const { ctx } = fakeContext();
    const asked = (await (
      await post("/api/v1/issues", { authorization: `Bearer ${agent.secret}` }, { postId }, ctx)
    ).json()) as { approval: { id: string } };
    expect(await issueForApproval(db(), asked.approval.id)).toBeNull();
    await post(`/api/v1/approvals/${asked.approval.id}/approve`, { cookie }, {}, ctx);
    const [row] = await db().select().from(issues);
    expect(await issueForApproval(db(), asked.approval.id)).toBe(row?.id);
    expect(await db().select().from(approvalRequests)).toHaveLength(1);
  });
});

describe("what the list shows about a send", () => {
  it("shows when it went out, to how many, and why a send failed", async () => {
    const sentAt = new Date(Date.now() - 60_000);
    const sent = await addIssue({
      status: "sent",
      sentAt,
      recipientCount: 42,
      createdAt: new Date(Date.now() - 120_000),
    });
    const failed = await addIssue({
      status: "failed",
      failure: "Resend does not accept this key.",
      createdAt: new Date(Date.now() - 180_000),
    });
    const cookie = await signIn("owner@example.test", "owner");
    const res = await app.request(`${BASE_URL}/api/v1/issues`, { headers: { cookie } }, testEnv);
    const body = (await res.json()) as {
      data: {
        id: string;
        status: string;
        sentAt: string | null;
        recipientCount: number | null;
        failure: string;
      }[];
    };
    expect(body.data.find((row) => row.id === sent)).toMatchObject({
      status: "sent",
      sentAt: sentAt.toISOString(),
      recipientCount: 42,
      failure: "",
    });
    expect(body.data.find((row) => row.id === failed)).toMatchObject({
      status: "failed",
      sentAt: null,
      recipientCount: null,
      failure: "Resend does not accept this key.",
    });
  });
});
