import { env } from "cloudflare:test";
import { NonRetryableError } from "cloudflare:workflows";
import { readBroadcastId, saveBroadcastId, saveEmailSettings, saveResendKey } from "@altpress/core";
import { createKeyRing } from "@altpress/crypto";
import {
  activityEntries,
  createDb,
  emailLinks,
  eq,
  issues,
  posts,
  settings,
  subscribers,
} from "@altpress/db";
import { type BroadcastInput, EmailError, type ResendBroadcasts } from "@altpress/email";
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
async function addPost(status: "draft" | "published" = "published") {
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
      status,
      createdByType: "user",
      createdById: owner.id,
      publishedAt: new Date(),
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

async function ready(extra: Partial<typeof issues.$inferInsert> = {}) {
  await connect();
  await addReaders(2);
  const postId = await addPost();
  return { postId, issueId: await addIssue(postId, extra) };
}

async function issueOf(id: string) {
  const [row] = await db().select().from(issues).where(eq(issues.id, id));
  return row as typeof issues.$inferSelect;
}

beforeEach(async () => {
  await resetDatabase();
  counter = 0;
});

describe("one send run", () => {
  it("makes the broadcast and sends it once, then records it", async () => {
    const { issueId, postId } = await ready();
    const resend = fakeResend();
    const { lock, phase } = fakeLock();
    const step = fakeStep();
    await runSendIssue(testEnv, { issueId }, step, deps(resend, lock));

    expect(resend.calls).toEqual(["create", `send:${BROADCAST}`]);
    expect(resend.keys.every((key) => key === API_KEY)).toBe(true);
    const made = resend.created[0] as BroadcastInput;
    expect(made.segmentId).toBe(SEGMENT);
    expect(made.from).toBe('"Small Print" <hello@news.example.test>');
    expect(made.subject).toBe("A <b>post</b> 1");
    expect(made.html).toContain("The words of it.");
    expect(made.html).toContain("{{{RESEND_UNSUBSCRIBE_URL}}}");
    // The link to the post goes through our own counting address (D-091), and that address leads to the post.
    expect(made.html).toContain(`href="https://news.example.test/e/c/${issueId}/1"`);
    expect(made.html).not.toContain(`href="https://news.example.test/post-1"`);
    const [postLink] = await db().select().from(emailLinks).where(eq(emailLinks.issueId, issueId));
    expect(postLink).toMatchObject({ position: 1, url: "https://news.example.test/post-1" });
    expect(made.html).not.toContain("<b>post</b>");
    expect(made.text).toContain("Unsubscribe: {{{RESEND_UNSUBSCRIBE_URL}}}");
    expect(phase()).toBe("sent");

    const row = await issueOf(issueId);
    expect(row).toMatchObject({ status: "sent", recipientCount: 2, failure: "", postId });
    expect(row.sentAt).toBeInstanceOf(Date);
    const log = await db()
      .select()
      .from(activityEntries)
      .where(eq(activityEntries.action, "issue.sent"));
    expect(log).toHaveLength(1);
    expect(log[0]?.actorType).toBe("system");
    expect(JSON.stringify(log[0]?.details)).not.toContain("@");
  });

  it("keeps the broadcast ID encrypted, and only for this issue", async () => {
    const { issueId } = await ready();
    await runSendIssue(testEnv, { issueId }, fakeStep(), deps(fakeResend(), fakeLock().lock));
    const row = await issueOf(issueId);
    expect(row.broadcastCiphertext).not.toBeNull();
    expect(JSON.stringify(row)).not.toContain(BROADCAST);
    expect(await readBroadcastId(db(), RING, issueId)).toBe(BROADCAST);
    const other = await addIssue(await addPost());
    expect(await readBroadcastId(db(), RING, other)).toBeNull();
    // The same text under another row is not readable: the row ID is part of the lock.
    await db()
      .update(issues)
      .set({
        broadcastKeyVersion: row.broadcastKeyVersion,
        broadcastIv: row.broadcastIv,
        broadcastCiphertext: row.broadcastCiphertext,
      })
      .where(eq(issues.id, other));
    await expect(readBroadcastId(db(), RING, other)).rejects.toThrow();
  });

  it("does nothing when the same run is played again", async () => {
    const { issueId } = await ready();
    const resend = fakeResend();
    const { lock } = fakeLock();
    await runSendIssue(testEnv, { issueId }, fakeStep(), deps(resend, lock));
    await runSendIssue(testEnv, { issueId }, fakeStep(), deps(resend, lock));
    expect(resend.calls).toEqual(["create", `send:${BROADCAST}`]);
  });

  it("does nothing for an issue that is gone or already failed", async () => {
    const resend = fakeResend();
    await runSendIssue(
      testEnv,
      { issueId: "iss_doesnotexist" },
      fakeStep(),
      deps(resend, fakeLock().lock),
    );
    const { issueId } = await ready();
    await db().update(issues).set({ status: "failed" }).where(eq(issues.id, issueId));
    await runSendIssue(testEnv, { issueId }, fakeStep(), deps(resend, fakeLock().lock));
    expect(resend.calls).toEqual([]);
  });

  it("adds new readers to Resend before it makes the broadcast", async () => {
    const { issueId } = await ready();
    const order: string[] = [];
    const resend = fakeResend({ create: () => order.push("create") });
    await runSendIssue(
      testEnv,
      { issueId },
      fakeStep(),
      deps(resend, fakeLock().lock, async () => order.push("sync")),
    );
    expect(order).toEqual(["sync", "create"]);
  });

  it("waits for the time when there is one, and not when there is none", async () => {
    const at = new Date(Date.now() + 3_600_000);
    const later = await ready({ scheduledFor: at });
    const step = fakeStep();
    await runSendIssue(
      testEnv,
      { issueId: later.issueId },
      step,
      deps(fakeResend(), fakeLock().lock),
    );
    expect(step.sleeps.map((date) => date.getTime())).toEqual([at.getTime()]);

    await resetDatabase();
    const now = await ready();
    const quick = fakeStep();
    await runSendIssue(
      testEnv,
      { issueId: now.issueId },
      quick,
      deps(fakeResend(), fakeLock().lock),
    );
    expect(quick.sleeps).toEqual([]);
    // A time that has passed while the run was down is not waited for.
    await resetDatabase();
    const past = await ready({ scheduledFor: new Date(Date.now() - 1000) });
    const late = fakeStep();
    await runSendIssue(
      testEnv,
      { issueId: past.issueId },
      late,
      deps(fakeResend(), fakeLock().lock),
    );
    expect(late.sleeps).toEqual([]);
  });

  it("marks the issue as sending while it runs", async () => {
    const { issueId } = await ready();
    let seen = "";
    const resend = fakeResend();
    const resendWithPeek = {
      ...resend,
      api: {
        ...resend.api,
        async createBroadcast(input: BroadcastInput) {
          seen = (await issueOf(issueId)).status;
          return resend.api.createBroadcast(input);
        },
      },
    };
    await runSendIssue(testEnv, { issueId }, fakeStep(), deps(resendWithPeek, fakeLock().lock));
    expect(seen).toBe("sending");
  });
});

describe("when something goes wrong", () => {
  it("tries the send again after a short failure, and sends only once", async () => {
    const { issueId } = await ready();
    const resend = fakeResend({
      send: (n) => {
        if (n === 1) throw new EmailError("provider_error", "Resend could not answer.", true, 503);
      },
      // The first try never reached Resend, so the broadcast is still a draft.
      status: () => "draft",
    });
    await runSendIssue(testEnv, { issueId }, fakeStep(), deps(resend, fakeLock().lock));
    expect(resend.calls).toEqual(["create", `send:${BROADCAST}`, "status", `send:${BROADCAST}`]);
    expect((await issueOf(issueId)).status).toBe("sent");
  });

  it("does not send again when Resend took the broadcast before the error", async () => {
    const { issueId } = await ready();
    const resend = fakeResend({
      send: (n) => {
        // The answer was lost after Resend had taken it.
        if (n === 1) throw new EmailError("provider_error", "Could not reach Resend.", true);
      },
      status: () => "sent",
    });
    await runSendIssue(testEnv, { issueId }, fakeStep(), deps(resend, fakeLock().lock));
    expect(resend.sentCount()).toBe(1);
    expect(resend.calls).toEqual(["create", `send:${BROADCAST}`, "status"]);
    expect((await issueOf(issueId)).status).toBe("sent");
  });

  it("does not make a second broadcast when the first one was saved before a crash", async () => {
    const { issueId } = await ready();
    const first = fakeResend();
    const crash = fakeStep();
    const original = crash.do;
    crash.do = (async (name: string, ...rest: unknown[]) => {
      if (name === "send the broadcast") throw new NonRetryableError("The machine stopped.");
      return (original as (n: string, ...r: unknown[]) => Promise<unknown>)(name, ...rest);
    }) as typeof crash.do;
    const { lock, phase } = fakeLock();
    await expect(runSendIssue(testEnv, { issueId }, crash, deps(first, lock))).rejects.toThrow();
    expect(first.calls).toEqual(["create"]);
    expect(phase()).toBe("created");
    // The run is replayed after the issue went back to a state that can be sent.
    await db().update(issues).set({ status: "queued", failure: "" }).where(eq(issues.id, issueId));
    const second = fakeResend();
    await runSendIssue(testEnv, { issueId }, fakeStep(), deps(second, lock));
    expect(second.calls).toEqual([`send:${BROADCAST}`]);
  });

  it("sends the saved broadcast when the run stopped before the lock heard of it", async () => {
    const { issueId } = await ready();
    await saveBroadcastId(db(), RING, issueId, BROADCAST);
    const resend = fakeResend();
    const { lock, phase } = fakeLock("new");
    await runSendIssue(testEnv, { issueId }, fakeStep(), deps(resend, lock));
    expect(resend.calls).toEqual([`send:${BROADCAST}`]);
    expect(phase()).toBe("sent");
    expect((await issueOf(issueId)).status).toBe("sent");
  });

  it("stops for good when Resend refuses the key, and says so in plain words", async () => {
    const { issueId } = await ready();
    const resend = fakeResend({
      create: () => {
        throw new EmailError("invalid_key", "Resend does not accept this key.", false, 401);
      },
    });
    await expect(
      runSendIssue(testEnv, { issueId }, fakeStep(), deps(resend, fakeLock().lock)),
    ).rejects.toThrow();
    expect(resend.calls).toEqual(["create"]);
    const row = await issueOf(issueId);
    expect(row.status).toBe("failed");
    expect(row.failure).toBe("Resend does not accept this key.");
    expect(JSON.stringify(row)).not.toContain(API_KEY);
    const log = await db()
      .select()
      .from(activityEntries)
      .where(eq(activityEntries.action, "issue.failed"));
    expect(log).toHaveLength(1);
  });

  it("tries a short failure at the broadcast step a few times, then fails", async () => {
    const { issueId } = await ready();
    const resend = fakeResend({
      create: () => {
        throw new EmailError("provider_error", "Resend could not answer.", true, 503);
      },
    });
    await expect(
      runSendIssue(testEnv, { issueId }, fakeStep(), deps(resend, fakeLock().lock)),
    ).rejects.toThrow();
    expect(resend.calls).toEqual(["create", "create", "create", "create", "create"]);
    expect((await issueOf(issueId)).status).toBe("failed");
  });

  it("says it is not sure when the send began and then failed for good", async () => {
    const { issueId } = await ready();
    const resend = fakeResend({
      send: () => {
        throw new EmailError(
          "provider_error",
          "Resend refused the request (status 422).",
          false,
          422,
        );
      },
    });
    await expect(
      runSendIssue(testEnv, { issueId }, fakeStep(), deps(resend, fakeLock().lock)),
    ).rejects.toThrow();
    const row = await issueOf(issueId);
    expect(row.status).toBe("failed");
    expect(row.failure).toContain("Check your broadcasts in Resend");
  });

  it("does not send a post that was taken down, or deleted, before the run", async () => {
    for (const change of [
      { status: "draft" as const },
      { deletedAt: new Date() },
      { kind: "page" as const },
    ]) {
      await resetDatabase();
      const { issueId, postId } = await ready();
      await db().update(posts).set(change).where(eq(posts.id, postId));
      const resend = fakeResend();
      await runSendIssue(testEnv, { issueId }, fakeStep(), deps(resend, fakeLock().lock));
      expect(resend.calls, JSON.stringify(change)).toEqual([]);
      const row = await issueOf(issueId);
      expect(row.status).toBe("failed");
      expect(row.failure).toBe("The post is no longer live, so nothing was sent.");
    }
  });

  it("does not send a post that was taken down while the run waited", async () => {
    const at = new Date(Date.now() + 3_600_000);
    const { issueId, postId } = await ready({ scheduledFor: at });
    const step = fakeStep();
    step.sleepUntil = async () => {
      await db().update(posts).set({ status: "draft" }).where(eq(posts.id, postId));
    };
    const resend = fakeResend();
    await expect(
      runSendIssue(testEnv, { issueId }, step, deps(resend, fakeLock().lock)),
    ).rejects.toThrow();
    expect(resend.calls).toEqual([]);
    expect((await issueOf(issueId)).status).toBe("failed");
  });

  it("does not send when nobody has confirmed any more", async () => {
    const { issueId } = await ready();
    await db().delete(subscribers);
    const resend = fakeResend();
    await runSendIssue(testEnv, { issueId }, fakeStep(), deps(resend, fakeLock().lock));
    expect(resend.calls).toEqual([]);
    expect((await issueOf(issueId)).failure).toContain("nobody was emailed");
  });

  it("fails clearly when Resend is not set up", async () => {
    await addReaders(1);
    const issueId = await addIssue(await addPost());
    const resend = fakeResend();
    await expect(
      runSendIssue(testEnv, { issueId }, fakeStep(), deps(resend, fakeLock().lock)),
    ).rejects.toThrow();
    expect(resend.calls).toEqual([]);
    expect((await issueOf(issueId)).failure).toContain("Resend is not set up");
  });

  it("fails clearly for a post text it cannot read and for a site address that is not one", async () => {
    const bad = await ready();
    await db().update(posts).set({ content: "{not json" }).where(eq(posts.id, bad.postId));
    await expect(
      runSendIssue(
        testEnv,
        { issueId: bad.issueId },
        fakeStep(),
        deps(fakeResend(), fakeLock().lock),
      ),
    ).rejects.toThrow();
    expect((await issueOf(bad.issueId)).failure).toBe("The post text could not be read.");

    await resetDatabase();
    const site = await ready();
    const wrongEnv = { ...testEnv, SITE_URL: "not a web address" } as Env;
    await expect(
      runSendIssue(
        wrongEnv,
        { issueId: site.issueId },
        fakeStep(),
        deps(fakeResend(), fakeLock().lock),
      ),
    ).rejects.toThrow();
    expect((await issueOf(site.issueId)).failure).toContain("not a web address");
  });

  it("never sends twice when the lock says it was sent", async () => {
    const { issueId } = await ready();
    const resend = fakeResend();
    await runSendIssue(testEnv, { issueId }, fakeStep(), deps(resend, fakeLock("sent").lock));
    expect(resend.calls).toEqual(["create"]);
    expect((await issueOf(issueId)).status).toBe("sent");
  });

  it("uses the site name from the settings in the footer", async () => {
    const { issueId } = await ready();
    await db()
      .insert(settings)
      .values({ key: "site.name", value: JSON.stringify("The Small Print") });
    const resend = fakeResend();
    await runSendIssue(testEnv, { issueId }, fakeStep(), deps(resend, fakeLock().lock));
    expect(resend.created[0]?.html).toContain("signed up for The Small Print");
  });
});

describe("the lock", () => {
  function plain() {
    let value: unknown;
    return createSendLock({
      async get() {
        return value;
      },
      async put(_key, next) {
        value = next;
      },
    });
  }

  it("moves only forward and says go once", async () => {
    const lock = plain();
    expect(await lock.phase()).toBe("new");
    await expect(lock.begin()).rejects.toThrow();
    await lock.created();
    expect(await lock.begin()).toBe("go");
    expect(await lock.begin()).toBe("unsure");
    await lock.created();
    expect(await lock.phase()).toBe("sending");
    await lock.sent();
    expect(await lock.begin()).toBe("done");
    await lock.created();
    expect(await lock.phase()).toBe("sent");
  });

  it("treats an unknown stored word as new", async () => {
    const lock = createSendLock({
      async get() {
        return "garbage";
      },
      async put() {},
    });
    expect(await lock.phase()).toBe("new");
  });
});
