import { and, type Db, eq, isNotNull, lte, newsletterDrafts, posts, sql } from "@altpress/db";
import { activityInsert } from "./activity";
import { CoreError } from "./errors";
import { type Actor, decide } from "./permissions";

/** A deleted post stays in the trash this many days. Then the clock removes it for good. */
export const TRASH_DAYS = 30;
const DAY_MS = 86_400_000;

/** The most items one "empty the trash" call removes. A bigger trash needs a second press (D-129, D-130). */
export const EMPTY_TRASH_LIMIT = 100;
const EMPTY_STEP = 50;

/** The time a post deleted at `deletedAt` is removed for good. */
export function purgeTime(deletedAt: Date): Date {
  return new Date(deletedAt.getTime() + TRASH_DAYS * DAY_MS);
}

/**
 * Removes posts that have been in the trash for 30 days. A person deleted each one and the
 * dashboard said it would go, so this runs as the system, like the clock that publishes a post a
 * person scheduled. Safe to run twice: a post that is gone is not found again. Tags on the post
 * go with it (the database cascades), and so does the Newsletter writing agent's letter record for
 * the post, which waited hidden in the trash too (D-123). The activity log keeps the entry. Returns
 * how many it removed.
 */
export async function purgeTrash(db: Db, now: Date = new Date()): Promise<number> {
  const old = await db
    .select({ id: posts.id, status: posts.status })
    .from(posts)
    .where(
      and(
        isNotNull(posts.deletedAt),
        lte(posts.deletedAt, new Date(now.getTime() - TRASH_DAYS * DAY_MS)),
      ),
    )
    .orderBy(posts.deletedAt)
    .limit(50);
  let removed = 0;
  for (const row of old) {
    // `deleted_at is not null` again: a post restored a moment ago must never be removed.
    const [gone] = await db.batch([
      db
        .delete(posts)
        .where(and(eq(posts.id, row.id), sql`${posts.deletedAt} is not null`))
        .returning({ id: posts.id }),
    ]);
    if (gone.length === 0) continue;
    await db.delete(newsletterDrafts).where(eq(newsletterDrafts.postId, row.id));
    await activityInsert(
      db,
      { type: "system" },
      {
        action: "post.purged",
        targetType: "post",
        targetId: row.id,
        details: { status: row.status },
      },
    );
    removed += 1;
  }
  return removed;
}

/**
 * Removes every post in the trash now, instead of waiting for the 30 days (D-130). This cannot be
 * undone, so only a person with the right to delete posts (Owner or Editor) can do it, in the
 * dashboard after a question. A key, an agent and the system are refused. It is the same removal
 * the clock does (`purgeTrash`): tags and the Newsletter writing agent's letter record go with the
 * post. Each post removed is written to the activity log with the person's name. A post restored a
 * moment ago is kept. Safe to run twice. Removes at most `EMPTY_TRASH_LIMIT` and says if more are
 * left.
 */
export async function emptyTrash(
  db: Db,
  actor: Actor,
): Promise<{ removed: number; more: boolean }> {
  if (actor.type !== "user" || decide(actor, "posts.edit_any") !== "allow") {
    throw new CoreError("not_allowed", "You do not have permission to do this.");
  }
  let removed = 0;
  while (removed < EMPTY_TRASH_LIMIT) {
    const batch = await db
      .select({ id: posts.id, status: posts.status })
      .from(posts)
      .where(isNotNull(posts.deletedAt))
      .orderBy(posts.deletedAt)
      .limit(Math.min(EMPTY_STEP, EMPTY_TRASH_LIMIT - removed));
    if (batch.length === 0) return { removed, more: false };
    for (const row of batch) {
      // `deleted_at is not null` again: a post restored a moment ago must never be removed.
      const [gone] = await db.batch([
        db
          .delete(posts)
          .where(and(eq(posts.id, row.id), sql`${posts.deletedAt} is not null`))
          .returning({ id: posts.id }),
      ]);
      if (gone.length === 0) continue;
      await db.delete(newsletterDrafts).where(eq(newsletterDrafts.postId, row.id));
      await activityInsert(db, actor, {
        action: "post.emptied",
        targetType: "post",
        targetId: row.id,
        details: { status: row.status },
      });
      removed += 1;
    }
  }
  const [left] = await db
    .select({ id: posts.id })
    .from(posts)
    .where(isNotNull(posts.deletedAt))
    .limit(1);
  return { removed, more: left !== undefined };
}

/**
 * Deletes one post in the trash for good, now (D-132). Same removal as the clock and as
 * `emptyTrash`, for one post. Only an Owner or Editor can do it. A post that is not in the trash
 * gives `not_found`, so a second press is safe and a live post can never be removed here. The
 * removal is written to the activity log with the person's name.
 */
export async function deletePostForGood(db: Db, actor: Actor, id: string): Promise<void> {
  if (actor.type !== "user" || decide(actor, "posts.edit_any") !== "allow") {
    throw new CoreError("not_allowed", "You do not have permission to do this.");
  }
  const [row] = await db
    .select({ status: posts.status })
    .from(posts)
    .where(and(eq(posts.id, id), isNotNull(posts.deletedAt)))
    .limit(1);
  if (!row) throw new CoreError("not_found", "No post in the trash has this ID.");
  // `deleted_at is not null` again: a post restored a moment ago must never be removed.
  const [gone] = await db.batch([
    db
      .delete(posts)
      .where(and(eq(posts.id, id), sql`${posts.deletedAt} is not null`))
      .returning({ id: posts.id }),
  ]);
  if (gone.length === 0) throw new CoreError("not_found", "No post in the trash has this ID.");
  await db.delete(newsletterDrafts).where(eq(newsletterDrafts.postId, id));
  await activityInsert(db, actor, {
    action: "post.removed",
    targetType: "post",
    targetId: id,
    details: { status: row.status },
  });
}
