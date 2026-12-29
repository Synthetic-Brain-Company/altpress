import { env } from "cloudflare:test";
import { NonRetryableError } from "cloudflare:workflows";
import { saveEmailSettings, saveResendKey } from "@altpress/core";
import { createKeyRing } from "@altpress/crypto";
import { createDb, issues, posts, subscribers } from "@altpress/db";
import type { BroadcastInput, ResendBroadcasts } from "@altpress/email";
import { beforeEach, describe, expect, it } from "vitest";
import { createSendLock, type LockPhase } from "../src/send-lock";
import { type LockClient, runSendIssue, type SendDeps } from "../src/send-workflow";
import { resetDatabase } from "./migrate";
import { addTopic } from "./topic";

const MASTER_KEY = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
const RING = createKeyRing([{ version: 1, key: MASTER_KEY }]);
const owner = { type: "user", id: "usr_00000000000000000000000a", role: "owner" } as const;
const API_KEY = "re_madeUpKeyForTests123";
const SEGMENT = "seg_made_up_1";
const BROADCAST = "bc_made_up_1";
const testEnv = { ...env, MASTER_KEY, SITE_URL: "https://news.example.test" } as unknown as Env;
const db = () => createDb(env.DB);

/** A step that runs each function at once, and tries again like Workflows do (with no waiting). */
function fakeStep() {
  const names: string[] = [];
  const sleeps: Date[] = [];
  const step = {
    names,
    sleeps,
    async do(name: string, a: unknown, b?: unknown) {
      names.push(name);
      const fn = (typeof a === "function" ? a : b) as () => Promise<unknown>;
      const limit =
        typeof a === "function" ? 0 : ((a as { retries?: { limit: number } }).retries?.limit ?? 0);
      let last: unknown;
      for (let attempt = 0; attempt <= limit; attempt += 1) {
        try {
          return await fn();
        } catch (error) {
          last = error;
          if (error instanceof NonRetryableError) break;
        }
      }
      throw last;
    },
    async sleepUntil(_name: string, at: Date) {
      sleeps.push(at);
    },
  };
  return step as typeof step & Pick<import("cloudflare:workers").WorkflowStep, "do" | "sleepUntil">;
}

/** A fake Resend. `script` lets a test make one call fail. */
function fakeResend(
  script: { create?: () => void; send?: (n: number) => void; status?: () => string } = {},
) {
  const calls: string[] = [];
  const created: BroadcastInput[] = [];
  let sends = 0;
  let sentOut = false;
  const api: ResendBroadcasts = {
    async createBroadcast(input) {
      calls.push("create");
      script.create?.();
      created.push(input);
      return BROADCAST;
    },
    async sendBroadcast(id) {
      calls.push(`send:${id}`);
      sends += 1;
      script.send?.(sends);
      sentOut = true;
    },
    async getBroadcastStatus() {
      calls.push("status");
      return script.status ? script.status() : sentOut ? "sent" : "draft";
    },
  };
  return { api, calls, created, sentCount: () => sends, keys: [] as string[] };
}

function fakeLock(start: LockPhase = "new") {
  let phase: LockPhase = start;
  const storage = {
    async get() {
      return phase;
    },
    async put(_key: string, value: unknown) {
      phase = value as LockPhase;
    },
  };
  const lock = createSendLock(storage);
  return { lock: lock as LockClient, phase: () => phase };
}

function deps(
  resend: ReturnType<typeof fakeResend>,
  lock: LockClient,
  sync = async () => 0,
): SendDeps {
  return {
    lock,
    broadcasts: (apiKey) => {
      resend.keys.push(apiKey);
      return resend.api;
    },
    sync,
  };
}

let counter = 0;
async function addPost(extra: Partial<typeof posts.$inferInsert> = {}) {
  counter += 1;
  const id = `pst_${String(counter).padStart(24, "0")}`;
  await db()
    .insert(posts)
    .values({
      id,
      title: `A <b>post</b> ${counter}`,
      slug: `post-${counter}`,
      content: JSON.stringify({
        type: "doc",
        content: [{ type: "paragraph", content: [{ type: "text", text: "The words of it." }] }],
      }),
      status: "published",
      createdByType: "user",
      createdById: owner.id,
      publishedAt: new Date(),
      ...extra,
    });
  return id;
}

async function addReaders(count: number) {
  for (let i = 0; i < count; i += 1) {
    await db()
      .insert(subscribers)
      .values({
        email: `reader${i}@example.test`,
        status: "confirmed",
        requestedAt: new Date(),
        confirmedAt: new Date(),
      });
  }
}

async function addIssue(postId: string, extra: Partial<typeof issues.$inferInsert> = {}) {
  const [row] = await db()
    .insert(issues)
    .values({ postId, requestedByType: "user", requestedById: owner.id, ...extra })
    .returning();
  return (row as typeof issues.$inferSelect).id;
}

async function connect() {
  await saveResendKey(db(), RING, owner, API_KEY);
  await saveEmailSettings(db(), RING, owner, {
    fromName: "Small Print",
    fromAddress: "hello@news.example.test",
    segmentId: SEGMENT,
    postalAddress: "1 Example Road\nTown, 12345",
  });
  await addTopic(db(), RING);
}

async function ready(post: Partial<typeof posts.$inferInsert> = {}) {
  await connect();
  await addReaders(2);
  const postId = await addPost(post);
  return { postId, issueId: await addIssue(postId) };
}

beforeEach(async () => {
  await resetDatabase();
  counter = 0;
});

async function run(post: Partial<typeof posts.$inferInsert>) {
  const { issueId } = await ready(post);
  const resend = fakeResend();
  const { lock } = fakeLock();
  await runSendIssue(testEnv, { issueId }, fakeStep(), deps(resend, lock));
  return resend.created[0] as BroadcastInput;
}

describe("the subject line and preview text of an issue", () => {
  it("send the subject line and preview text the writer chose", async () => {
    const made = await run({
      emailSubject: "Who pays the UPI fee?",
      emailPreview: "A short line for the inbox.",
    });
    expect(made.subject).toBe("Who pays the UPI fee?");
    expect(made.html).toContain("A short line for the inbox.");
  });

  it("use the post title and the start of the text when none was chosen", async () => {
    const made = await run({});
    expect(made.subject).toBe("A <b>post</b> 1");
    expect(made.html).toContain("The words of it.");
  });

  it("use the title when only the preview text was chosen", async () => {
    const made = await run({ emailPreview: "Only a preview." });
    expect(made.subject).toBe("A <b>post</b> 1");
    expect(made.html).toContain("Only a preview.");
  });

  it("keep the chosen subject as plain text, not as HTML in the email body", async () => {
    const made = await run({ emailSubject: "A <b>bold</b> idea", emailPreview: "<i>x</i>" });
    expect(made.subject).toBe("A <b>bold</b> idea");
    expect(made.html).not.toContain("<i>x</i>");
  });
});
