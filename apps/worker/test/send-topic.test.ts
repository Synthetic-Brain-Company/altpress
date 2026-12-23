import { env } from "cloudflare:test";
import { NonRetryableError } from "cloudflare:workflows";
import { saveEmailSettings, saveResendKey } from "@altpress/core";
import { createKeyRing } from "@altpress/crypto";
import { createDb, eq, issues, posts, subscribers, topics } from "@altpress/db";
import type { BroadcastInput, ResendBroadcasts } from "@altpress/email";
import { beforeEach, describe, expect, it } from "vitest";
import { createSendLock, type LockPhase } from "../src/send-lock";
import { type LockClient, runSendIssue, type SendDeps } from "../src/send-workflow";
import { resetDatabase } from "./migrate";
import { addTopic, TOPIC_RESEND_ID } from "./topic";

const MASTER_KEY = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
const RING = createKeyRing([{ version: 1, key: MASTER_KEY }]);
const owner = { type: "user", id: "usr_00000000000000000000000a", role: "owner" } as const;
const testEnv = { ...env, MASTER_KEY, SITE_URL: "https://news.example.test" } as unknown as Env;
const db = () => createDb(env.DB);

/** A step that runs each function at once, with no retries and no waiting. */
const step = {
  async do(_name: string, a: unknown, b?: unknown) {
    const fn = (typeof a === "function" ? a : b) as () => Promise<unknown>;
    return await fn();
  },
  async sleepUntil() {},
} as unknown as Parameters<typeof runSendIssue>[2];

function fakeResend() {
  const created: BroadcastInput[] = [];
  const api: ResendBroadcasts = {
    async createBroadcast(input) {
      created.push(input);
      return "bc_made_up_1";
    },
    async sendBroadcast() {},
    async getBroadcastStatus() {
      return "draft";
    },
  };
  return { api, created };
}

function deps(resend: ReturnType<typeof fakeResend>): SendDeps {
  let phase: LockPhase = "new";
  const lock = createSendLock({
    async get() {
      return phase;
    },
    async put(_key: string, value: unknown) {
      phase = value as LockPhase;
    },
  }) as LockClient;
  return { lock, broadcasts: () => resend.api, sync: async () => 0 };
}

async function addIssue(extra: Partial<typeof issues.$inferInsert> = {}) {
  await saveResendKey(db(), RING, owner, "made-up-resend-key-for-tests");
  await saveEmailSettings(db(), RING, owner, {
    fromAddress: "hello@news.example.test",
    segmentId: "seg_made_up_1",
    postalAddress: "1 Example Road\nTown, 12345",
  });
  await db().insert(subscribers).values({
    email: "reader@example.test",
    status: "confirmed",
    requestedAt: new Date(),
    confirmedAt: new Date(),
  });
  const postId = `pst_${"1".padStart(24, "0")}`;
  await db()
    .insert(posts)
    .values({
      id: postId,
      title: "A post",
      slug: "a-post",
      content: JSON.stringify({
        type: "doc",
        content: [{ type: "paragraph", content: [{ type: "text", text: "The words of it." }] }],
      }),
      status: "published",
      createdByType: "user",
      createdById: owner.id,
      publishedAt: new Date(),
    });
  const [row] = await db()
    .insert(issues)
    .values({ postId, requestedByType: "user", requestedById: owner.id, ...extra })
    .returning();
  return (row as typeof issues.$inferSelect).id;
}

async function failureOf(issueId: string) {
  const [row] = await db().select().from(issues).where(eq(issues.id, issueId));
  return row as typeof issues.$inferSelect;
}

beforeEach(async () => {
  await resetDatabase();
});

describe("the topic of a send", () => {
  it("gives Resend the Resend ID of the issue's own topic", async () => {
    await addTopic(db(), RING, "First", "resend_topic_first");
    const second = await addTopic(db(), RING, "Second", "resend_topic_second");
    const issueId = await addIssue({ topicId: second });
    const resend = fakeResend();
    await runSendIssue(testEnv, { issueId }, step, deps(resend));
    expect(resend.created).toHaveLength(1);
    expect(resend.created[0]?.topicId).toBe("resend_topic_second");
    expect((await failureOf(issueId)).status).toBe("sent");
  });

  it("uses the only topic for an issue that was queued before topics existed", async () => {
    await addTopic(db(), RING);
    const issueId = await addIssue();
    const resend = fakeResend();
    await runSendIssue(testEnv, { issueId }, step, deps(resend));
    expect(resend.created[0]?.topicId).toBe(TOPIC_RESEND_ID);
  });

  it("stops with a plain sentence when the site has no topic, and makes no broadcast", async () => {
    const issueId = await addIssue();
    const resend = fakeResend();
    await expect(runSendIssue(testEnv, { issueId }, step, deps(resend))).rejects.toThrow(
      NonRetryableError,
    );
    expect(resend.created).toEqual([]);
    const row = await failureOf(issueId);
    expect(row.status).toBe("failed");
    expect(row.failure).toBe(
      "Add a topic in Settings, Email sending, first. Every email goes to one topic.",
    );
  });

  it("stops when an old issue has no topic and the site has several", async () => {
    await addTopic(db(), RING, "First");
    await addTopic(db(), RING, "Second");
    const issueId = await addIssue();
    const resend = fakeResend();
    await expect(runSendIssue(testEnv, { issueId }, step, deps(resend))).rejects.toThrow();
    expect(resend.created).toEqual([]);
    expect((await failureOf(issueId)).failure).toBe("Choose a topic for this email.");
  });

  it("stops when the issue's topic is gone", async () => {
    const topicId = await addTopic(db(), RING);
    const issueId = await addIssue({ topicId });
    await db().delete(topics).where(eq(topics.id, topicId));
    const resend = fakeResend();
    await expect(runSendIssue(testEnv, { issueId }, step, deps(resend))).rejects.toThrow();
    expect(resend.created).toEqual([]);
    expect((await failureOf(issueId)).failure).toBe(
      "The topic for this email is gone. Add a topic in Settings, Email sending, then try again.",
    );
  });
});
