import { env } from "cloudflare:test";
import { createAuth } from "@altpress/auth";
import {
  createAgentKey,
  failIssue,
  finishIssue,
  issueAttempt,
  loadSendJob,
  markIssueSending,
  saveBroadcastId,
  saveEmailSettings,
  saveResendKey,
} from "@altpress/core";
import { createKeyRing } from "@altpress/crypto";
import { activityEntries, createDb, eq, issues, posts, subscribers, user } from "@altpress/db";
import {
  type BroadcastInput,
  createTestOutbox,
  EmailError,
  type ResendBroadcasts,
} from "@altpress/email";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { createSendLock } from "../src/send-lock";
import { startSendWorkflow, startStaleSends } from "../src/send-start";
import { type LockClient, runSendIssue, type SendDeps } from "../src/send-workflow";
import { resetDatabase } from "./migrate";
import { addTopic } from "./topic";

const BASE_URL = "http://localhost:8787";
const AUTH_SECRET = "made-up-test-secret-that-is-long-enough-123456";
const MASTER_KEY = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
const RING = createKeyRing([{ version: 1, key: MASTER_KEY }]);
const OWNER_ID = "usr_00000000000000000000000a";
const owner = { type: "user", id: OWNER_ID, role: "owner" } as const;
const BROADCAST = "bc_made_up_1";
const testEnv = {
  ...env,
  ENV: "test",
  SITE_URL: BASE_URL,
  BETTER_AUTH_SECRET: AUTH_SECRET,
  MASTER_KEY,
} as unknown as Env;
const db = () => createDb(env.DB);
const app = createApp();

/** One real lock logic for each name, kept in a Map so a test can look at it. */
const stores = new Map<string, Map<string, unknown>>();
function lockFor(name: string) {
  let store = stores.get(name);
  if (!store) {
    store = new Map();
    stores.set(name, store);
  }
  const kept = store;
  return createSendLock({
    async get(key) {
      return kept.get(key);
    },
    async put(key, value) {
      kept.set(key, value);
    },
  });
}

/** A stand-in for the execution context: the lock objects and the send starter. */
function fakeContext() {
  const started: { id: string; params: { issueId: string; attempt?: number } }[] = [];
  const ctx = {
    waitUntil() {},
    passThroughOnException() {},
    exports: {
      SendLock: { getByName: (name: string) => lockFor(name) },
      SendIssue: {
        async create(options: { id: string; params: { issueId: string; attempt?: number } }) {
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

function post(path: string, headers: Record<string, string>, ctx?: ExecutionContext) {
  return app.request(
    `${BASE_URL}/api/v1/issues${path}`,
    { method: "POST", headers: { "content-type": "application/json", ...headers }, body: "{}" },
    testEnv,
    ctx,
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

async function addIssue(extra: Partial<typeof issues.$inferInsert> = {}) {
  const postId = await addPost();
  const [row] = await db()
    .insert(issues)
    .values({ postId, requestedByType: "user", requestedById: OWNER_ID, ...extra })
    .returning();
  return { postId, issueId: (row as typeof issues.$inferSelect).id };
}

async function connect() {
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
}

async function issueOf(id: string) {
  const [row] = await db().select().from(issues).where(eq(issues.id, id));
  return row as typeof issues.$inferSelect;
}

const FUTURE = () => new Date(Date.now() + 3 * 24 * 3600_000);

beforeEach(async () => {
  await resetDatabase();
  counter = 0;
  stores.clear();
});

describe("POST /api/v1/issues/{id}/cancel", () => {
  it("stops a send that waits for its time, and the API calls it cancelled", async () => {
    const { issueId } = await addIssue({ status: "sending", scheduledFor: FUTURE() });
    const cookie = await signIn("owner@example.test", "owner");
    const { ctx } = fakeContext();
    const res = await post(`/${issueId}/cancel`, { cookie }, ctx);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ id: issueId, status: "cancelled", failure: "" });
    const row = await issueOf(issueId);
    expect(row.status).toBe("failed");
    expect(row.cancelledAt).toBeInstanceOf(Date);
    expect(
      await lockFor(issueId)
        .begin()
        .catch(() => "threw"),
    ).toBe("cancelled");
    const log = await db()
      .select()
      .from(activityEntries)
      .where(eq(activityEntries.action, "issue.cancelled"));
    expect(log).toHaveLength(1);
    expect(log[0]).toMatchObject({ actorType: "user", targetId: issueId });
  });

  it("shows up as cancelled in the list too", async () => {
    const { issueId } = await addIssue({ status: "queued", scheduledFor: FUTURE() });
    const cookie = await signIn("owner@example.test", "owner");
    await post(`/${issueId}/cancel`, { cookie }, fakeContext().ctx);
    const res = await app.request(`${BASE_URL}/api/v1/issues`, { headers: { cookie } }, testEnv);
    const body = (await res.json()) as { data: { id: string; status: string }[] };
    expect(body.data.find((row) => row.id === issueId)?.status).toBe("cancelled");
  });

  it("cannot stop an email that is already going out", async () => {
    const { issueId } = await addIssue({ status: "sending" });
    const lock = lockFor(issueId);
    await lock.created();
    expect(await lock.begin()).toBe("go");
    const cookie = await signIn("owner@example.test", "owner");
    const res = await post(`/${issueId}/cancel`, { cookie }, fakeContext().ctx);
    expect(res.status).toBe(409);
    expect(((await res.json()) as { error: { message: string } }).error.message).toContain(
      "already going out",
    );
    expect(await issueOf(issueId)).toMatchObject({ status: "sending", cancelledAt: null });
    expect(await lock.begin()).toBe("unsure");
  });

  it("refuses an issue that was sent, failed or cancelled, and one that is not there", async () => {
    const sent = await addIssue({ status: "sent" });
    const failed = await addIssue({ status: "failed", failure: "Something broke." });
    const gone = await addIssue({ status: "failed", cancelledAt: new Date() });
    const cookie = await signIn("owner@example.test", "owner");
    const { ctx } = fakeContext();
    const words: Record<string, string> = {
      [sent.issueId]: "already sent",
      [failed.issueId]: "already stopped",
      [gone.issueId]: "already cancelled",
    };
    for (const id of [sent.issueId, failed.issueId, gone.issueId]) {
      const res = await post(`/${id}/cancel`, { cookie }, ctx);
      expect(res.status).toBe(409);
      expect(((await res.json()) as { error: { message: string } }).error.message).toContain(
        words[id] as string,
      );
    }
    expect((await post("/iss_nothere/cancel", { cookie }, ctx)).status).toBe(404);
    expect(await issueOf(sent.issueId)).toMatchObject({ status: "sent" });
    expect(await issueOf(failed.issueId)).toMatchObject({ cancelledAt: null });
  });

  it("an editor may cancel, an author, a key and a visitor may not", async () => {
    const { issueId } = await addIssue({ status: "sending", scheduledFor: FUTURE() });
    await signIn("owner@example.test", "owner");
    const author = await signIn("author@example.test", "author");
    const editor = await signIn("editor@example.test", "editor");
    const key = await createAgentKey(db(), owner, {
      name: "K",
      scopes: ["send:request", "posts:read"],
    });
    const { ctx } = fakeContext();
    expect((await post(`/${issueId}/cancel`, { cookie: author }, ctx)).status).toBe(403);
    expect(
      (await post(`/${issueId}/cancel`, { authorization: `Bearer ${key.secret}` }, ctx)).status,
    ).toBe(403);
    expect((await post(`/${issueId}/cancel`, {}, ctx)).status).toBe(401);
    expect(await issueOf(issueId)).toMatchObject({ status: "sending", cancelledAt: null });
    expect((await post(`/${issueId}/cancel`, { cookie: editor }, ctx)).status).toBe(200);
  });
});

describe("POST /api/v1/issues/{id}/retry", () => {
  it("starts a failed send again as a new try, with its own run", async () => {
    const { issueId } = await addIssue({ status: "failed", failure: "Resend said no." });
    const cookie = await signIn("owner@example.test", "owner");
    const { ctx, started } = fakeContext();
    const res = await post(`/${issueId}/retry`, { cookie }, ctx);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ id: issueId, status: "queued", failure: "" });
    expect(await issueOf(issueId)).toMatchObject({ status: "queued", failure: "", attempt: 1 });
    expect(started).toEqual([{ id: `${issueId}-1`, params: { issueId, attempt: 1 } }]);
    const log = await db()
      .select()
      .from(activityEntries)
      .where(eq(activityEntries.action, "issue.retried"));
    expect(log).toHaveLength(1);
  });

  it("sends a cancelled send again, and the lock lets it go on", async () => {
    const { issueId } = await addIssue({ status: "sending", scheduledFor: FUTURE() });
    const cookie = await signIn("owner@example.test", "owner");
    const { ctx, started } = fakeContext();
    await post(`/${issueId}/cancel`, { cookie }, ctx);
    const lock = lockFor(issueId);
    await lock.created();
    expect(await lock.begin()).toBe("cancelled");
    const res = await post(`/${issueId}/retry`, { cookie }, ctx);
    expect(res.status).toBe(200);
    expect(await issueOf(issueId)).toMatchObject({
      status: "queued",
      cancelledAt: null,
      attempt: 1,
    });
    expect(started).toHaveLength(1);
    expect(await lock.begin()).toBe("go");
  });

  it("each try gets its own run ID", async () => {
    const { issueId } = await addIssue({ status: "failed" });
    const cookie = await signIn("owner@example.test", "owner");
    const { ctx, started } = fakeContext();
    await post(`/${issueId}/retry`, { cookie }, ctx);
    await failIssue(db(), issueId, "It broke again.", 1);
    await post(`/${issueId}/retry`, { cookie }, ctx);
    expect(started.map((run) => run.id)).toEqual([`${issueId}-1`, `${issueId}-2`]);
    expect(await issueAttempt(db(), issueId)).toBe(2);
  });

  it("refuses an issue that has not stopped, one that was sent, and one that is not there", async () => {
    const queued = await addIssue({ status: "queued" });
    const sending = await addIssue({ status: "sending" });
    const sent = await addIssue({ status: "sent" });
    const cookie = await signIn("owner@example.test", "owner");
    const { ctx, started } = fakeContext();
    const words: Record<string, string> = {
      [queued.issueId]: "has not stopped",
      [sending.issueId]: "has not stopped",
      [sent.issueId]: "already sent",
    };
    for (const id of [queued.issueId, sending.issueId, sent.issueId]) {
      const res = await post(`/${id}/retry`, { cookie }, ctx);
      expect(res.status).toBe(409);
      expect(((await res.json()) as { error: { message: string } }).error.message).toContain(
        words[id] as string,
      );
    }
    expect((await post("/iss_nothere/retry", { cookie }, ctx)).status).toBe(404);
    expect(started).toHaveLength(0);
    expect(await issueOf(sent.issueId)).toMatchObject({ status: "sent", attempt: 0 });
  });

  it("an author, a key and a visitor may not", async () => {
    const { issueId } = await addIssue({ status: "failed" });
    await signIn("owner@example.test", "owner");
    const author = await signIn("author@example.test", "author");
    const key = await createAgentKey(db(), owner, {
      name: "K",
      scopes: ["send:request", "posts:read"],
    });
    const { ctx, started } = fakeContext();
    expect((await post(`/${issueId}/retry`, { cookie: author }, ctx)).status).toBe(403);
    expect(
      (await post(`/${issueId}/retry`, { authorization: `Bearer ${key.secret}` }, ctx)).status,
    ).toBe(403);
    expect((await post(`/${issueId}/retry`, {}, ctx)).status).toBe(401);
    expect(started).toHaveLength(0);
    expect(await issueOf(issueId)).toMatchObject({ status: "failed", attempt: 0 });
  });
});

/** Fake steps and Resend, as in send-issue.test.ts. */
function fakeStep() {
  return {
    async do(_name: string, a: unknown, b?: unknown) {
      const fn = (typeof a === "function" ? a : b) as () => Promise<unknown>;
      return await fn();
    },
    async sleepUntil() {},
  } as unknown as Pick<import("cloudflare:workers").WorkflowStep, "do" | "sleepUntil">;
}

function fakeResend(status = () => "draft") {
  const calls: string[] = [];
  const api: ResendBroadcasts = {
    async createBroadcast(_input: BroadcastInput) {
      calls.push("create");
      return BROADCAST;
    },
    async sendBroadcast() {
      calls.push("send");
    },
    async getBroadcastStatus() {
      calls.push("status");
      return status();
    },
  };
  return { api, calls };
}

function runDeps(resend: ReturnType<typeof fakeResend>, name: string): SendDeps {
  return {
    lock: lockFor(name) as LockClient,
    broadcasts: () => resend.api,
    sync: async () => 0,
  };
}

describe("a send run after cancel and retry", () => {
  it("a run that wakes after a cancel sends nothing and leaves the issue cancelled", async () => {
    await connect();
    const { issueId } = await addIssue({ status: "sending", scheduledFor: FUTURE() });
    const cookie = await signIn("owner@example.test", "owner");
    await post(`/${issueId}/cancel`, { cookie }, fakeContext().ctx);
    const resend = fakeResend();
    await runSendIssue(testEnv, { issueId }, fakeStep(), runDeps(resend, issueId));
    expect(resend.calls).toEqual([]);
    expect(await issueOf(issueId)).toMatchObject({ status: "failed", failure: "" });
    expect((await issueOf(issueId)).cancelledAt).toBeInstanceOf(Date);
  });

  it("a cancel after the broadcast was made still stops the send", async () => {
    await connect();
    const { issueId } = await addIssue();
    const resend = fakeResend();
    const lock = lockFor(issueId);
    // The run makes the broadcast, then a person cancels, then the run reaches the send.
    const stepOrder: string[] = [];
    const step = {
      async do(name: string, a: unknown, b?: unknown) {
        stepOrder.push(name);
        const fn = (typeof a === "function" ? a : b) as () => Promise<unknown>;
        const result = await fn();
        if (name === "make the broadcast") await lock.cancel();
        return result;
      },
      async sleepUntil() {},
    } as unknown as Pick<import("cloudflare:workers").WorkflowStep, "do" | "sleepUntil">;
    await runSendIssue(testEnv, { issueId }, step, runDeps(resend, issueId));
    expect(resend.calls).toEqual(["create"]);
    expect(stepOrder).toContain("send the broadcast");
    expect((await issueOf(issueId)).status).not.toBe("sent");
  });

  it("an old run does not touch an issue that was tried again", async () => {
    await connect();
    const { issueId, postId } = await addIssue({ status: "failed" });
    const cookie = await signIn("owner@example.test", "owner");
    await post(`/${issueId}/retry`, { cookie }, fakeContext().ctx);
    // The old run (try 0) wakes up. Even with the post gone, it must not fail the new try.
    await db().update(posts).set({ status: "draft" }).where(eq(posts.id, postId));
    const resend = fakeResend();
    await runSendIssue(testEnv, { issueId }, fakeStep(), runDeps(resend, issueId));
    expect(resend.calls).toEqual([]);
    expect(await issueOf(issueId)).toMatchObject({ status: "queued", failure: "", attempt: 1 });
  });

  it("the new run sends once and marks the issue sent", async () => {
    await connect();
    const { issueId } = await addIssue({ status: "failed", failure: "Resend said no." });
    const cookie = await signIn("owner@example.test", "owner");
    await post(`/${issueId}/retry`, { cookie }, fakeContext().ctx);
    const resend = fakeResend();
    await runSendIssue(testEnv, { issueId, attempt: 1 }, fakeStep(), runDeps(resend, issueId));
    expect(resend.calls).toEqual(["create", "send"]);
    expect(await issueOf(issueId)).toMatchObject({ status: "sent", recipientCount: 1 });
  });

  it("a send that may have gone out is not sent twice when tried again", async () => {
    await connect();
    const { issueId } = await addIssue({ status: "failed", failure: "We could not tell." });
    const cookie = await signIn("owner@example.test", "owner");
    // The first try made the broadcast and began to send, then failed.
    await saveBroadcastId(db(), RING, issueId, BROADCAST);
    const lock = lockFor(issueId);
    await lock.created();
    await lock.begin();
    await post(`/${issueId}/retry`, { cookie }, fakeContext().ctx);
    const first = fakeResend(() => "sent");
    await runSendIssue(testEnv, { issueId, attempt: 1 }, fakeStep(), runDeps(first, issueId));
    expect(first.calls).toEqual(["status"]);
    expect(await issueOf(issueId)).toMatchObject({ status: "sent" });
  });

  it("a send that did not go out is sent once when tried again", async () => {
    await connect();
    const { issueId } = await addIssue({ status: "failed", failure: "We could not tell." });
    const cookie = await signIn("owner@example.test", "owner");
    await saveBroadcastId(db(), RING, issueId, BROADCAST);
    const lock = lockFor(issueId);
    await lock.created();
    await lock.begin();
    await post(`/${issueId}/retry`, { cookie }, fakeContext().ctx);
    const resend = fakeResend(() => "draft");
    await runSendIssue(testEnv, { issueId, attempt: 1 }, fakeStep(), runDeps(resend, issueId));
    expect(resend.calls).toEqual(["status", "send"]);
    expect(await issueOf(issueId)).toMatchObject({ status: "sent" });
  });

  it("a run that is asleep when a person cancels sends nothing and ends quietly", async () => {
    await connect();
    const { issueId } = await addIssue({ status: "queued", scheduledFor: FUTURE() });
    const cookie = await signIn("owner@example.test", "owner");
    const resend = fakeResend();
    const step = {
      async do(_name: string, a: unknown, b?: unknown) {
        const fn = (typeof a === "function" ? a : b) as () => Promise<unknown>;
        return await fn();
      },
      // The person cancels while the run waits for the send time.
      async sleepUntil() {
        expect((await post(`/${issueId}/cancel`, { cookie }, fakeContext().ctx)).status).toBe(200);
      },
    } as unknown as Pick<import("cloudflare:workers").WorkflowStep, "do" | "sleepUntil">;
    await runSendIssue(testEnv, { issueId }, step, runDeps(resend, issueId));
    expect(resend.calls).toEqual([]);
    expect((await issueOf(issueId)).cancelledAt).toBeInstanceOf(Date);
  });

  it("a later try that fails is marked failed, with the words of the failure", async () => {
    await connect();
    const { issueId } = await addIssue({ status: "failed" });
    const cookie = await signIn("owner@example.test", "owner");
    await post(`/${issueId}/retry`, { cookie }, fakeContext().ctx);
    const refusing: ResendBroadcasts = {
      async createBroadcast() {
        throw new EmailError(
          "provider_error",
          "Resend refused the email (status 403).",
          false,
          403,
        );
      },
      async sendBroadcast() {},
      async getBroadcastStatus() {
        return "draft";
      },
    };
    const deps: SendDeps = {
      lock: lockFor(issueId) as LockClient,
      broadcasts: () => refusing,
      sync: async () => 0,
    };
    await expect(
      runSendIssue(testEnv, { issueId, attempt: 1 }, fakeStep(), deps),
    ).rejects.toThrow();
    expect(await issueOf(issueId)).toMatchObject({
      status: "failed",
      failure: "Resend refused the email (status 403).",
      attempt: 1,
    });
  });

  it("an error in an old run cannot fail the new try", async () => {
    await connect();
    const { issueId } = await addIssue({ status: "failed" });
    const cookie = await signIn("owner@example.test", "owner");
    await post(`/${issueId}/retry`, { cookie }, fakeContext().ctx);
    await failIssue(db(), issueId, "Old run says it failed.", 0);
    expect(await issueOf(issueId)).toMatchObject({ status: "queued", failure: "" });
  });
});

describe("the guards that keep an old run away", () => {
  it("a run for an earlier try changes nothing and sees nothing to do", async () => {
    await connect();
    const { issueId } = await addIssue({ status: "queued", attempt: 1 });
    expect(await loadSendJob(db(), issueId, 0)).toBe("done");
    expect(await loadSendJob(db(), issueId, 1)).toMatchObject({ issueId });
    await markIssueSending(db(), issueId, 0);
    expect((await issueOf(issueId)).status).toBe("queued");
    await markIssueSending(db(), issueId, 1);
    expect((await issueOf(issueId)).status).toBe("sending");
    await finishIssue(db(), issueId, 0);
    expect((await issueOf(issueId)).status).toBe("sending");
    await failIssue(db(), issueId, "Old.", 0);
    expect((await issueOf(issueId)).status).toBe("sending");
    await finishIssue(db(), issueId, 1);
    expect(await issueOf(issueId)).toMatchObject({ status: "sent", recipientCount: 1 });
  });
});

describe("the lock", () => {
  it("cancel works before the send begins, and not after", async () => {
    const lock = lockFor("a");
    expect(await lock.cancel()).toBe(true);
    expect(await lock.cancel()).toBe(true);
    const created = lockFor("b");
    await created.created();
    expect(await created.cancel()).toBe(true);
    const going = lockFor("c");
    await going.created();
    await going.begin();
    expect(await going.cancel()).toBe(false);
    await going.sent();
    expect(await going.cancel()).toBe(false);
  });

  it("a cancelled lock refuses to begin until it is opened again, and keeps its phase", async () => {
    const lock = lockFor("d");
    await lock.created();
    await lock.cancel();
    expect(await lock.begin()).toBe("cancelled");
    expect(await lock.phase()).toBe("created");
    await lock.reopen();
    expect(await lock.begin()).toBe("go");
  });

  it("a sent lock says done even if it was flagged", async () => {
    const lock = lockFor("e");
    await lock.created();
    await lock.cancel();
    await lock.sent();
    expect(await lock.begin()).toBe("done");
  });
});

describe("starting a run for a later try", () => {
  it("uses the issue ID for the first try and adds the try after it", async () => {
    const started: unknown[] = [];
    const ctx = { exports: { SendIssue: { create: async (o: unknown) => started.push(o) } } };
    await startSendWorkflow(() => ctx as never, "iss_a");
    await startSendWorkflow(() => ctx as never, "iss_a", 2);
    expect(started).toEqual([
      { id: "iss_a", params: { issueId: "iss_a" } },
      { id: "iss_a-2", params: { issueId: "iss_a", attempt: 2 } },
    ]);
  });

  it("the clock starts a stuck retry with the right try", async () => {
    const { issueId } = await addIssue({
      status: "queued",
      attempt: 3,
      createdAt: new Date(Date.now() - 3600_000),
    });
    const started: { id: string }[] = [];
    const ctx = {
      exports: { SendIssue: { create: async (o: { id: string }) => started.push(o) } },
    };
    await startStaleSends(db(), () => ctx as never);
    expect(started.map((run) => run.id)).toEqual([`${issueId}-3`]);
  });
});
