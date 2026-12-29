import { and, type Db, eq, isNotNull, lte, newsletterDrafts, posts, sql } from "@altpress/db";
import { activityInsert } from "./activity";

/** A deleted post stays in the trash this many days. Then the clock removes it for good. */
export const TRASH_DAYS = 30;
const DAY_MS = 86_400_000;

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
