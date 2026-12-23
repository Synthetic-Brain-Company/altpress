import { env } from "cloudflare:test";
import { createAuth } from "@altpress/auth";
import {
  broadcastFingerprint,
  createAgentKey,
  recordMailEvent,
  saveBroadcastId,
  saveEmailSettings,
  saveResendKey,
  saveResendWebhookSecret,
} from "@altpress/core";
import { createKeyRing } from "@altpress/crypto";
import { createDb, eq, issueMailEvents, issues, posts, subscribers, user } from "@altpress/db";
import { type BroadcastInput, createTestOutbox, type ResendBroadcasts } from "@altpress/email";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { createSendLock } from "../src/send-lock";
import { type LockClient, runSendIssue, type SendDeps } from "../src/send-workflow";
import { resetDatabase } from "./migrate";
import { addTopic } from "./topic";

const BASE_URL = "http://localhost:8787";
const AUTH_SECRET = "made-up-test-secret-that-is-long-enough-123456";
const MASTER_KEY = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
const FINGERPRINT_KEY = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
const RING = createKeyRing([{ version: 1, key: MASTER_KEY }]);
const SECRET = `whsec_${btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))))}`;
const OWNER_ID = "usr_00000000000000000000000a";
const owner = { type: "user", id: OWNER_ID, role: "owner" } as const;
const BROADCAST = "8b146471-e88e-4322-86af-016cd36fd216";
const OTHER_BROADCAST = "11111111-2222-3333-4444-555555555555";
const testEnv = {
  ...env,
  ENV: "test",
  SITE_URL: BASE_URL,
  BETTER_AUTH_SECRET: AUTH_SECRET,
  MASTER_KEY,
  FINGERPRINT_KEY,
} as unknown as Env;
const db = () => createDb(env.DB);
const app = createApp();

async function sign(id: string, timestamp: string, body: string) {
  const raw = atob(SECRET.slice("whsec_".length));
  const key = await crypto.subtle.importKey(
    "raw",
    Uint8Array.from(raw, (char) => char.charCodeAt(0)),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(`${id}.${timestamp}.${body}`),
  );
  return `v1,${btoa(String.fromCharCode(...new Uint8Array(signature)))}`;
}

/** A signed call from Resend. `callId` is the `svix-id`, the same on a call that is sent again. */
function hook(
  type: string,
  data: Record<string, unknown>,
  callId: string,
  environment: Env = testEnv,
) {
  const body = JSON.stringify({ type, data });
  const timestamp = String(Math.floor(Date.now() / 1000));
  return sign(callId, timestamp, body).then((signature) =>
    app.request(
      "/webhooks/resend",
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "svix-id": callId,
          "svix-timestamp": timestamp,
          "svix-signature": signature,
        },
        body,
      },
      environment,
    ),
  );
}

const mail = (broadcastId: unknown = BROADCAST, to = "reader@example.test") => ({
  broadcast_id: broadcastId,
  email_id: "em_made_up",
  to: [to],
});

let counter = 0;
async function addIssue(broadcastId: string | null = BROADCAST) {
  counter += 1;
  const postId = `pst_${String(counter).padStart(24, "0")}`;
  await db()
    .insert(posts)
    .values({
      id: postId,
      title: `Post ${counter}`,
      slug: `post-${counter}`,
      content: JSON.stringify({ type: "doc", content: [] }),
      status: "published",
      createdByType: "user",
      createdById: OWNER_ID,
      publishedAt: new Date(),
    });
  const [row] = await db()
    .insert(issues)
    .values({ postId, requestedByType: "user", requestedById: OWNER_ID, status: "sent" })
    .returning();
  const issueId = (row as typeof issues.$inferSelect).id;
  if (broadcastId) await saveBroadcastId(db(), RING, issueId, broadcastId, FINGERPRINT_KEY);
  return issueId;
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

type Listed = {
  id: string;
  delivery?: { delivered: number; bounced: number; complained: number };
};
async function list(cookie: string): Promise<Listed[]> {
  const res = await app.request(`${BASE_URL}/api/v1/issues`, { headers: { cookie } }, testEnv);
  expect(res.status).toBe(200);
  return ((await res.json()) as { data: Listed[] }).data;
}

const rows = () => db().select().from(issueMailEvents);

beforeEach(async () => {
  await resetDatabase();
  counter = 0;
  await saveResendWebhookSecret(db(), RING, owner, SECRET);
});

describe("delivery numbers from Resend calls", () => {
  it("counts delivered, hard bounced and complained emails for the issue that owns the broadcast", async () => {
    const issueId = await addIssue();
    const cookie = await signIn("owner@example.test", "owner");
    for (let i = 0; i < 3; i += 1) {
      expect((await hook("email.delivered", mail(), `msg_d${i}`)).status).toBe(200);
    }
    await hook("email.bounced", { ...mail(), bounce: { type: "Permanent" } }, "msg_b1");
    await hook("email.complained", mail(), "msg_c1");
    await hook("email.complained", mail(), "msg_c2");
    const listed = await list(cookie);
    expect(listed.find((row) => row.id === issueId)?.delivery).toEqual({
      delivered: 3,
      bounced: 1,
      complained: 2,
    });
  });

  it("counts a call once, however often Resend sends it", async () => {
    await addIssue();
    for (let i = 0; i < 3; i += 1) await hook("email.delivered", mail(), "msg_same");
    await hook("email.delivered", mail(), "msg_other");
    expect(await rows()).toHaveLength(2);
  });

  it("keeps the numbers of each issue apart, and shows 0 for an issue with no calls", async () => {
    const first = await addIssue(BROADCAST);
    const second = await addIssue(OTHER_BROADCAST);
    const third = await addIssue("22222222-3333-4444-5555-666666666666");
    const cookie = await signIn("owner@example.test", "owner");
    await hook("email.delivered", mail(BROADCAST), "msg_1");
    await hook("email.delivered", mail(OTHER_BROADCAST), "msg_2");
    await hook("email.delivered", mail(OTHER_BROADCAST), "msg_3");
    await hook("email.complained", mail(OTHER_BROADCAST), "msg_4");
    const listed = await list(cookie);
    const by = (id: string) => listed.find((row) => row.id === id)?.delivery;
    expect(by(first)).toEqual({ delivered: 1, bounced: 0, complained: 0 });
    expect(by(second)).toEqual({ delivered: 2, bounced: 0, complained: 1 });
    expect(by(third)).toEqual({ delivered: 0, bounced: 0, complained: 0 });
  });

  it("does not count a soft bounce, an open, a click, a delay or a send", async () => {
    await addIssue();
    await hook("email.bounced", { ...mail(), bounce: { type: "Transient" } }, "msg_1");
    await hook("email.bounced", { ...mail(), bounce: { type: "Undetermined" } }, "msg_2");
    for (const [index, type] of [
      "email.opened",
      "email.clicked",
      "email.delivery_delayed",
      "email.sent",
      "email.failed",
      "email.suppressed",
    ].entries()) {
      expect((await hook(type, mail(), `msg_x${index}`)).status).toBe(200);
    }
    expect(await rows()).toHaveLength(0);
  });

  it("ignores a call about a broadcast no issue owns, or with no usable broadcast ID", async () => {
    await addIssue();
    await hook("email.delivered", mail(OTHER_BROADCAST), "msg_1");
    for (const [index, broadcastId] of [null, "", 42, { id: BROADCAST }].entries()) {
      expect((await hook("email.delivered", mail(broadcastId), `msg_b${index}`)).status).toBe(200);
    }
    // A transactional email (no broadcast at all).
    expect(
      (await hook("email.delivered", { email_id: "em_1", to: ["a@example.test"] }, "msg_t")).status,
    ).toBe(200);
    expect(await rows()).toHaveLength(0);
  });

  it("counts nothing, and still answers 200, when the site has no fingerprint key", async () => {
    await addIssue();
    const withoutKey = { ...testEnv, FINGERPRINT_KEY: undefined } as unknown as Env;
    expect((await hook("email.delivered", mail(), "msg_1", withoutKey)).status).toBe(200);
    expect(await rows()).toHaveLength(0);
  });

  it("still marks a reader who bounced or complained as gone, and counts it too", async () => {
    await addIssue();
    await db()
      .insert(subscribers)
      .values([
        { email: "a@example.test", status: "confirmed", requestedAt: new Date() },
        { email: "b@example.test", status: "confirmed", requestedAt: new Date() },
      ]);
    await hook(
      "email.bounced",
      { ...mail(BROADCAST, "a@example.test"), bounce: { type: "Permanent" } },
      "msg_1",
    );
    await hook("email.complained", mail(BROADCAST, "b@example.test"), "msg_2");
    const statuses = (await db().select().from(subscribers)).map((row) => row.status).sort();
    expect(statuses).toEqual(["bounced", "complained"]);
    expect(await rows()).toHaveLength(2);
  });

  it("refuses an unsigned call and counts nothing", async () => {
    await addIssue();
    const res = await app.request(
      "/webhooks/resend",
      {
        method: "POST",
        headers: { "svix-id": "msg_1", "svix-timestamp": "1", "svix-signature": "v1,AAAA" },
        body: JSON.stringify({ type: "email.delivered", data: mail() }),
      },
      testEnv,
    );
    expect(res.status).toBe(401);
    expect(await rows()).toHaveLength(0);
  });
});

describe("what is stored", () => {
  it("keeps no address and no plain broadcast ID in the event rows", async () => {
    await addIssue();
    await hook("email.delivered", mail(BROADCAST, "private.reader@example.test"), "msg_1");
    const text = JSON.stringify(await rows());
    expect(text).not.toContain("example.test");
    expect(text).not.toContain(BROADCAST);
  });

  it("keeps the broadcast ID only as an encrypted value and a fingerprint", async () => {
    const issueId = await addIssue();
    const [row] = await db().select().from(issues).where(eq(issues.id, issueId));
    const text = JSON.stringify(row);
    expect(text).not.toContain(BROADCAST);
    expect(row?.broadcastFingerprint).toBe(await broadcastFingerprint(FINGERPRINT_KEY, BROADCAST));
    expect(row?.broadcastFingerprint).not.toContain(BROADCAST);
    // Another key gives another fingerprint, so it cannot be looked up without the key.
    const other = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
    expect(await broadcastFingerprint(other, BROADCAST)).not.toBe(row?.broadcastFingerprint);
  });

  it("saves no fingerprint when no key is given, and keeps the first ID if saved twice", async () => {
    const issueId = await addIssue(null);
    await saveBroadcastId(db(), RING, issueId, BROADCAST);
    const [first] = await db().select().from(issues).where(eq(issues.id, issueId));
    expect(first?.broadcastFingerprint).toBeNull();
    expect(first?.broadcastCiphertext).not.toBeNull();
    await saveBroadcastId(db(), RING, issueId, OTHER_BROADCAST, FINGERPRINT_KEY);
    const [second] = await db().select().from(issues).where(eq(issues.id, issueId));
    expect(second?.broadcastFingerprint).toBeNull();
    expect(second?.broadcastCiphertext).toBe(first?.broadcastCiphertext);
  });

  it("refuses an empty or very long call ID and broadcast ID", async () => {
    await addIssue();
    for (const eventId of ["", "x".repeat(201)]) {
      expect(
        await recordMailEvent(db(), FINGERPRINT_KEY, {
          eventId,
          kind: "delivered",
          broadcastId: BROADCAST,
        }),
      ).toBe(false);
    }
    for (const broadcastId of ["", "x".repeat(201)]) {
      expect(
        await recordMailEvent(db(), FINGERPRINT_KEY, {
          eventId: "msg_1",
          kind: "delivered",
          broadcastId,
        }),
      ).toBe(false);
    }
    expect(
      await recordMailEvent(db(), FINGERPRINT_KEY, {
        eventId: "msg_9",
        kind: "delivered",
        broadcastId: OTHER_BROADCAST,
      }),
    ).toBe(false);
    expect(
      await recordMailEvent(db(), FINGERPRINT_KEY, {
        eventId: "msg_1",
        kind: "delivered",
        broadcastId: BROADCAST,
      }),
    ).toBe(true);
    expect(
      await recordMailEvent(db(), FINGERPRINT_KEY, {
        eventId: "msg_1",
        kind: "delivered",
        broadcastId: BROADCAST,
      }),
    ).toBe(false);
  });
});

describe("the API", () => {
  it("shows delivery in the list only, and not to an author, a key or a visitor", async () => {
    await addIssue();
    await signIn("owner@example.test", "owner");
    const author = await signIn("author@example.test", "author");
    const key = await createAgentKey(db(), owner, { name: "K", scopes: ["send:request"] });
    const get = (headers: Record<string, string>) =>
      app.request(`${BASE_URL}/api/v1/issues`, { headers }, testEnv);
    expect((await get({ cookie: author })).status).toBe(403);
    expect((await get({ authorization: `Bearer ${key.secret}` })).status).toBe(403);
    expect((await get({})).status).toBe(401);
  });

  it("keeps the answer that makes one issue as it was, without delivery", async () => {
    const cookie = await signIn("owner@example.test", "owner");
    counter += 1;
    const postId = `pst_${String(counter).padStart(24, "0")}`;
    await db()
      .insert(posts)
      .values({
        id: postId,
        title: "Fresh",
        slug: "fresh",
        content: JSON.stringify({ type: "doc", content: [] }),
        status: "published",
        createdByType: "user",
        createdById: OWNER_ID,
        publishedAt: new Date(),
      });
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
    const ctx = {
      waitUntil() {},
      passThroughOnException() {},
      exports: { SendIssue: { async create() {} }, SendLock: { getByName: () => ({}) } },
    } as unknown as ExecutionContext;
    const res = await app.request(
      `${BASE_URL}/api/v1/issues`,
      {
        method: "POST",
        headers: { cookie, "content-type": "application/json" },
        body: JSON.stringify({ postId }),
      },
      testEnv,
      ctx,
    );
    expect(res.status).toBe(201);
    expect(Object.keys((await res.json()) as object)).not.toContain("delivery");
  });
});

describe("the send run saves the fingerprint", () => {
  const store = new Map<string, unknown>();
  const lock = createSendLock({
    async get(key) {
      return store.get(key);
    },
    async put(key, value) {
      store.set(key, value);
    },
  });

  function fakeStep() {
    return {
      async do(_name: string, a: unknown, b?: unknown) {
        return await ((typeof a === "function" ? a : b) as () => Promise<unknown>)();
      },
      async sleepUntil() {},
    } as unknown as Pick<import("cloudflare:workers").WorkflowStep, "do" | "sleepUntil">;
  }

  const deps = (): SendDeps => ({
    lock: lock as LockClient,
    broadcasts: () =>
      ({
        async createBroadcast(_input: BroadcastInput) {
          return BROADCAST;
        },
        async sendBroadcast() {},
        async getBroadcastStatus() {
          return "draft";
        },
      }) satisfies ResendBroadcasts,
    sync: async () => 0,
  });

  async function prepare() {
    store.clear();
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
    const issueId = await addIssue(null);
    await db().update(issues).set({ status: "queued" }).where(eq(issues.id, issueId));
    return issueId;
  }

  it("so a call about the new broadcast finds its issue", async () => {
    const issueId = await prepare();
    await runSendIssue(testEnv, { issueId }, fakeStep(), deps());
    const [row] = await db().select().from(issues).where(eq(issues.id, issueId));
    expect(row?.status).toBe("sent");
    expect(row?.broadcastFingerprint).toBe(await broadcastFingerprint(FINGERPRINT_KEY, BROADCAST));
    await hook("email.delivered", mail(), "msg_1");
    expect((await rows())[0]).toMatchObject({ issueId, kind: "delivered" });
  });
});
