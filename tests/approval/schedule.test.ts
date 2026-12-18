import { env } from "cloudflare:test";
import { beforeEach, describe, expect, it } from "vitest";
import { resetDatabase } from "../../apps/worker/test/migrate";
import {
  type Actor,
  createDraft,
  decideApproval,
  deletePost,
  publishDue,
  publishPost,
  unschedulePost,
} from "../../packages/core/src/index";
import {
  activityEntries,
  approvalRequests,
  createDb,
  eq,
  posts,
} from "../../packages/db/src/index";

// Written by hand from CLAUDE.md (Hard rules 2): a key can never make a post live, and that holds
// for a schedule too. Only a person sets a time, directly or by approving. The clock job only
// finishes what a person already decided. A failing test here means software can publish alone.

const db = () => createDb(env.DB);
const owner: Actor = { type: "user", id: "usr_owner", role: "owner" };
const author: Actor = { type: "user", id: "usr_author", role: "author" };
const key: Actor = {
  type: "agent_key",
  id: "key_agent",
  scopes: ["drafts:write", "posts:read", "publish:request"],
};
const draftOnlyKey: Actor = { type: "agent_key", id: "key_writer", scopes: ["drafts:write"] };
const HOUR = 3_600_000;
const inHours = (hours: number) => new Date(Date.now() + hours * HOUR);

async function draft(actor: Actor = owner, title = "A draft") {
  return (await createDraft(db(), actor, { title })).post;
}
async function row(id: string) {
  const [found] = await db().select().from(posts).where(eq(posts.id, id));
  if (!found) throw new Error("no post");
  return found;
}
async function refusal(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    return error as { code: string; field?: string | null };
  }
  throw new Error("Expected a refusal.");
}
async function overdue(id: string) {
  await db()
    .update(posts)
    .set({ scheduledAt: new Date(Date.now() - 1000) })
    .where(eq(posts.id, id));
}

beforeEach(resetDatabase);

describe("scheduling a post", () => {
  it("lets an owner schedule at once, and records it", async () => {
    const post = await draft();
    const at = inHours(5);
    const result = await publishPost(db(), owner, post.id, { scheduledAt: at.toISOString() });
    expect(result.outcome).toBe("scheduled");
    const saved = await row(post.id);
    expect(saved.status).toBe("scheduled");
    expect(saved.scheduledAt?.getTime()).toBe(at.getTime());
    expect(saved.publishedAt).toBeNull();
    const log = await db().select().from(activityEntries);
    expect(log.map((entry) => entry.action)).toContain("post.scheduled");
  });

  it("never lets a key set the time. It makes a request and the post does not change", async () => {
    const post = await draft(key);
    const at = inHours(5);
    const result = await publishPost(db(), key, post.id, { scheduledAt: at.toISOString() });
    expect(result.outcome).toBe("waiting");
    const saved = await row(post.id);
    expect(saved.status).toBe("draft");
    expect(saved.scheduledAt).toBeNull();
    const [request] = await db().select().from(approvalRequests);
    expect(request?.scheduledFor?.getTime()).toBe(at.getTime());
    expect(request?.willHappen).toContain(at.toUTCString());
  });

  it("refuses a key without the scope, and an author", async () => {
    const own = await draft(draftOnlyKey);
    expect(
      (await refusal(publishPost(db(), draftOnlyKey, own.id, { scheduledAt: inHours(2) }))).code,
    ).toBe("not_allowed");
    const mine = await draft(author);
    expect(
      (await refusal(publishPost(db(), author, mine.id, { scheduledAt: inHours(2) }))).code,
    ).toBe("not_allowed");
    expect((await row(own.id)).status).toBe("draft");
    expect((await row(mine.id)).status).toBe("draft");
    expect(await db().select().from(approvalRequests)).toHaveLength(0);
  });

  it("sets the schedule when a person approves a key's request, and not before", async () => {
    const post = await draft(key);
    const at = inHours(8);
    const result = await publishPost(db(), key, post.id, { scheduledAt: at });
    if (result.outcome !== "waiting") throw new Error("expected a request");
    expect((await row(post.id)).status).toBe("draft");
    await decideApproval(db(), owner, result.approval.id, "approved");
    const saved = await row(post.id);
    expect(saved.status).toBe("scheduled");
    expect(saved.scheduledAt?.getTime()).toBe(at.getTime());
  });

  it("publishes at once if a person approves after the time has passed", async () => {
    const post = await draft(key);
    const result = await publishPost(db(), key, post.id, { scheduledAt: inHours(1) });
    if (result.outcome !== "waiting") throw new Error("expected a request");
    await db()
      .update(approvalRequests)
      .set({ scheduledFor: new Date(Date.now() - 1000) })
      .where(eq(approvalRequests.id, result.approval.id));
    await decideApproval(db(), owner, result.approval.id, "approved");
    expect((await row(post.id)).status).toBe("published");
  });

  it("leaves the post a draft when a person rejects the request", async () => {
    const post = await draft(key);
    const result = await publishPost(db(), key, post.id, { scheduledAt: inHours(3) });
    if (result.outcome !== "waiting") throw new Error("expected a request");
    await decideApproval(db(), owner, result.approval.id, "rejected");
    expect((await row(post.id)).status).toBe("draft");
  });

  it("keeps one waiting request when a key asks again with another time", async () => {
    const post = await draft(key);
    const same = inHours(3);
    await publishPost(db(), key, post.id, { scheduledAt: same });
    await publishPost(db(), key, post.id, { scheduledAt: same }); // same ask: same request
    expect(await db().select().from(approvalRequests)).toHaveLength(1);
    const later = inHours(9);
    await publishPost(db(), key, post.id, { scheduledAt: later });
    const all = await db().select().from(approvalRequests);
    expect(all.filter((request) => request.status === "waiting")).toHaveLength(1);
    expect(all.find((request) => request.status === "waiting")?.scheduledFor?.getTime()).toBe(
      later.getTime(),
    );
  });

  it("refuses a time that is not real, in the past, or more than a year away", async () => {
    const post = await draft();
    for (const bad of ["tomorrow-ish", "", new Date(Date.now() - 1000), inHours(24 * 366), 5]) {
      const refused = await refusal(publishPost(db(), owner, post.id, { scheduledAt: bad }));
      expect(refused.code).toBe("invalid_input");
      expect(refused.field).toBe("scheduledAt");
    }
    expect((await row(post.id)).status).toBe("draft");
  });

  it("does not schedule a post that is already live", async () => {
    const post = await draft();
    await publishPost(db(), owner, post.id);
    const refused = await refusal(publishPost(db(), owner, post.id, { scheduledAt: inHours(2) }));
    expect(refused.code).toBe("conflict");
    expect((await row(post.id)).status).toBe("published");
  });

  it("lets a person change the time, and publish a scheduled post now", async () => {
    const post = await draft();
    await publishPost(db(), owner, post.id, { scheduledAt: inHours(2) });
    const later = inHours(30);
    await publishPost(db(), owner, post.id, { scheduledAt: later });
    expect((await row(post.id)).scheduledAt?.getTime()).toBe(later.getTime());
    await publishPost(db(), owner, post.id);
    const saved = await row(post.id);
    expect(saved.status).toBe("published");
    expect(saved.scheduledAt).toBeNull();
  });
});

describe("cancelling a schedule", () => {
  it("puts the post back to a draft, for a person only", async () => {
    const post = await draft();
    await publishPost(db(), owner, post.id, { scheduledAt: inHours(4) });
    expect((await refusal(unschedulePost(db(), key, post.id))).code).toBe("not_allowed");
    expect((await refusal(unschedulePost(db(), author, post.id))).code).toBe("not_allowed");
    expect((await row(post.id)).status).toBe("scheduled");
    await unschedulePost(db(), owner, post.id);
    const saved = await row(post.id);
    expect(saved.status).toBe("draft");
    expect(saved.scheduledAt).toBeNull();
    expect((await refusal(unschedulePost(db(), owner, post.id))).code).toBe("conflict");
  });
});

describe("the clock job", () => {
  it("makes only due, scheduled posts live", async () => {
    const due = await draft(owner, "Due");
    const later = await draft(owner, "Later");
    const plain = await draft(owner, "Plain draft");
    await publishPost(db(), owner, due.id, { scheduledAt: inHours(1) });
    await publishPost(db(), owner, later.id, { scheduledAt: inHours(5) });
    await overdue(due.id);
    expect(await publishDue(db())).toBe(1);
    expect((await row(due.id)).status).toBe("published");
    expect((await row(due.id)).publishedAt).not.toBeNull();
    expect((await row(later.id)).status).toBe("scheduled");
    expect((await row(plain.id)).status).toBe("draft");
  });

  it("ignores a draft that still has an old time in it", async () => {
    const post = await draft(owner, "Old time");
    await db()
      .update(posts)
      .set({ scheduledAt: new Date(Date.now() - 1000) })
      .where(eq(posts.id, post.id));
    expect(await publishDue(db())).toBe(0);
    expect((await row(post.id)).status).toBe("draft");
  });

  it("is safe to run twice, and logs the system as the actor once", async () => {
    const post = await draft();
    await publishPost(db(), owner, post.id, { scheduledAt: inHours(1) });
    await overdue(post.id);
    expect(await publishDue(db())).toBe(1);
    expect(await publishDue(db())).toBe(0);
    const published = (await db().select().from(activityEntries)).filter(
      (entry) => entry.action === "post.published",
    );
    expect(published).toHaveLength(1);
    expect(published[0]?.actorType).toBe("system");
  });

  it("leaves a cancelled, deleted or taken-back post alone", async () => {
    const cancelled = await draft(owner, "Cancelled");
    const removed = await draft(owner, "Removed");
    for (const post of [cancelled, removed]) {
      await publishPost(db(), owner, post.id, { scheduledAt: inHours(1) });
      await overdue(post.id);
    }
    await unschedulePost(db(), owner, cancelled.id);
    await db()
      .update(posts)
      .set({ status: "scheduled", scheduledAt: new Date(Date.now() - 1000) })
      .where(eq(posts.id, removed.id));
    await deletePost(db(), owner, removed.id);
    expect(await publishDue(db())).toBe(0);
    expect((await row(cancelled.id)).status).toBe("draft");
    expect((await row(removed.id)).status).toBe("scheduled");
  });

  it("can look at one post only", async () => {
    const one = await draft(owner, "One");
    const two = await draft(owner, "Two");
    for (const post of [one, two]) {
      await publishPost(db(), owner, post.id, { scheduledAt: inHours(1) });
      await overdue(post.id);
    }
    expect(await publishDue(db(), new Date(), one.id)).toBe(1);
    expect((await row(two.id)).status).toBe("scheduled");
  });
});
