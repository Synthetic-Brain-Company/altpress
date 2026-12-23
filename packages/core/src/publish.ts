import { and, type Db, eq, lte, posts, sql } from "@altpress/db";
import { activityInsert } from "./activity";
import { bumpContentVersion } from "./content-version";
import { CoreError } from "./errors";
import type { Actor } from "./permissions";
import { keepSearchFresh } from "./search";

/**
 * Makes a post live. This is the only code that sets a post to published. The caller must have
 * passed the approval gate first: either a person with the right role asked, or a person approved
 * a key's request. It is safe to run twice: a post that is already live is not changed again.
 * Returns true when this call made the post live.
 */
export async function applyPublish(
  db: Db,
  actor: Actor,
  postId: string,
  details: Record<string, unknown> = {},
): Promise<boolean> {
  const now = new Date();
  const changed = await db
    .update(posts)
    .set({
      status: "published",
      // A post that was emailed or set for both keeps its delivery. A plain draft goes to the web.
      delivery: sql`case when ${posts.delivery} = 'none' then 'web' else ${posts.delivery} end`,
      // An imported post keeps the date it had on its old site, but never one in the future.
      publishedAt: sql`min(coalesce(${posts.originalPublishedAt}, ${now.getTime()}), ${now.getTime()})`,
      scheduledAt: null,
      updatedAt: now,
    })
    .where(
      and(
        eq(posts.id, postId),
        sql`${posts.status} <> 'published'`,
        sql`${posts.deletedAt} is null`,
      ),
    )
    .returning({ id: posts.id });
  if (changed.length === 0) return false;
  await activityInsert(db, actor, {
    action: "post.published",
    targetType: "post",
    targetId: postId,
    details,
  });
  await bumpContentVersion(db);
  await keepSearchFresh(db, postId);
  return true;
}

/** A post may be scheduled at most this far ahead. A Workflow can sleep for up to a year. */
export const MAX_SCHEDULE_AHEAD_MS = 365 * 86_400_000;

/** Checks a schedule time. It must be a real time, in the future, and no more than a year away. */
export function checkedScheduleTime(value: unknown, now: Date = new Date()): Date {
  const at = value instanceof Date ? value : typeof value === "string" ? new Date(value) : null;
  if (!at || Number.isNaN(at.getTime())) {
    throw new CoreError("invalid_input", "The time is not valid.", "scheduledAt");
  }
  if (at.getTime() <= now.getTime()) {
    throw new CoreError("invalid_input", "Pick a time in the future.", "scheduledAt");
  }
  if (at.getTime() > now.getTime() + MAX_SCHEDULE_AHEAD_MS) {
    throw new CoreError("invalid_input", "Pick a time within the next year.", "scheduledAt");
  }
  return at;
}

/**
 * Sets a draft (or a post that is already scheduled) to go live at `at`. Like `applyPublish`, the
 * caller must have passed the approval gate first. A live post is not changed. Returns true when
 * this call set the time.
 */
export async function applySchedule(
  db: Db,
  actor: Actor,
  postId: string,
  at: Date,
  details: Record<string, unknown> = {},
): Promise<boolean> {
  const changed = await db
    .update(posts)
    .set({ status: "scheduled", scheduledAt: at, updatedAt: new Date() })
    .where(
      and(
        eq(posts.id, postId),
        sql`${posts.status} in ('draft', 'scheduled')`,
        sql`${posts.deletedAt} is null`,
      ),
    )
    .returning({ id: posts.id });
  if (changed.length === 0) return false;
  await activityInsert(db, actor, {
    action: "post.scheduled",
    targetType: "post",
    targetId: postId,
    details: { ...details, scheduledAt: at.toISOString() },
  });
  return true;
}

/**
 * Makes scheduled posts live when their time has come. The person (or the person who approved a
 * key's request) already decided, so this runs as the system. Safe to run twice and from two
 * places at once (the Workflow and the cron): `applyPublish` changes a post only once.
 * With `postId` it looks at that one post. Returns how many posts it made live.
 */
export async function publishDue(db: Db, now: Date = new Date(), postId?: string): Promise<number> {
  const due = await db
    .select({ id: posts.id })
    .from(posts)
    .where(
      and(
        eq(posts.status, "scheduled"),
        sql`${posts.deletedAt} is null`,
        lte(posts.scheduledAt, now),
        postId ? eq(posts.id, postId) : undefined,
      ),
    )
    .orderBy(posts.scheduledAt)
    .limit(50);
  let published = 0;
  for (const row of due) {
    if (await applyPublish(db, { type: "system" }, row.id, { scheduled: true })) published += 1;
  }
  return published;
}
