import {
  and,
  type Db,
  desc,
  eq,
  isNotNull,
  isNull,
  issues,
  newsletterDrafts,
  posts,
  sql,
} from "@altpress/db";
import { activityInsert } from "./activity";
import { decodeCursor, encodeCursor } from "./cursor";
import { CoreError } from "./errors";
import { type Actor, assertAllowed, decide } from "./permissions";
import { deletePost, restorePost } from "./posts";
import { EMPTY_TRASH_LIMIT, purgeTime } from "./trash";

// This file is for a person's delete only. It is apart from `newsletter-drafts.ts` on purpose: that
// file is what the Newsletter writing agent uses, and it must have no way to delete (D-117, D-121).
// The agents package never imports this file, and a test checks it.

/**
 * Deletes a letter: its draft post goes to the trash for 30 days like any deleted post, and the
 * letter goes with it. The record and its suggested lines are kept, hidden, until the post is
 * removed for good: restoring the post from the trash brings the letter back (D-123). Only a
 * person with the right to delete posts, and never a key. A letter that was sent, or whose post is
 * live or scheduled, is refused (`conflict`): a post that readers can see is deleted from the posts
 * list, not from here. A letter that is not shown (gone, or its post is already in the trash)
 * gives `not_found`, so a second delete is safe.
 */
export async function deleteNewsletterDraft(db: Db, actor: Actor, id: string): Promise<void> {
  assertAllowed(actor, "agents.run");
  if (actor.type !== "user") {
    throw new CoreError("not_allowed", "Only a person can delete a letter.");
  }
  const [row] = await db
    .select({ postId: newsletterDrafts.postId, status: posts.status })
    .from(newsletterDrafts)
    .innerJoin(posts, and(eq(posts.id, newsletterDrafts.postId), isNull(posts.deletedAt)))
    .where(eq(newsletterDrafts.id, id))
    .limit(1);
  if (!row) throw new CoreError("not_found", "This newsletter draft does not exist.");
  const [sent] = await db
    .select({ id: issues.id })
    .from(issues)
    .where(eq(issues.postId, row.postId))
    .limit(1);
  if (row.status !== "draft" || sent) {
    throw new CoreError(
      "conflict",
      "This letter is live, scheduled or was sent. Delete it from the posts list instead.",
    );
  }
  // The Idempotency-Key is only for a retry of the run. Freeing it lets the writer make a new
  // letter with the same key while this one waits in the trash.
  await db
    .update(newsletterDrafts)
    .set({ idempotencyKey: null })
    .where(eq(newsletterDrafts.id, id));
  await deletePost(db, actor, row.postId);
  await activityInsert(db, actor, {
    action: "newsletter.draft_deleted",
    targetType: "post",
    targetId: row.postId,
    details: { draftId: id },
  });
}

const DEFAULT_PAGE_SIZE = 20;
const MAX_PAGE_SIZE = 50;

export interface DeletedLetter {
  id: string;
  postId: string;
  title: string;
  createdAt: Date;
  /** When the draft post went to the trash. */
  deletedAt: Date;
  /** The day the clock removes the post and the letter for good. */
  purgeAt: Date;
}

/**
 * Letters whose draft post is in the trash, the most recently deleted first, a page at a time
 * (D-125). It shows the title and the dates only, not the suggested lines. Person only.
 */
export async function listDeletedLetters(
  db: Db,
  actor: Actor,
  options: { limit?: number; cursor?: string } = {},
): Promise<{ items: DeletedLetter[]; nextCursor: string | null }> {
  assertAllowed(actor, "agents.run");
  if (actor.type !== "user") {
    throw new CoreError("not_allowed", "Only a person can see deleted letters.");
  }
  const limit = Math.min(
    Math.max(Math.trunc(options.limit ?? DEFAULT_PAGE_SIZE), 1),
    MAX_PAGE_SIZE,
  );
  const after = options.cursor ? decodeCursor(options.cursor) : null;
  const rows = await db
    .select({
      id: newsletterDrafts.id,
      postId: newsletterDrafts.postId,
      title: posts.title,
      createdAt: newsletterDrafts.createdAt,
      deletedAt: posts.deletedAt,
    })
    .from(newsletterDrafts)
    .innerJoin(posts, and(eq(posts.id, newsletterDrafts.postId), isNotNull(posts.deletedAt)))
    .where(
      after
        ? sql`(${posts.deletedAt} < ${after.at} or (${posts.deletedAt} = ${after.at} and ${newsletterDrafts.id} < ${after.id}))`
        : undefined,
    )
    .orderBy(desc(posts.deletedAt), desc(newsletterDrafts.id))
    .limit(limit + 1);
  const items: DeletedLetter[] = [];
  for (const row of rows.slice(0, limit)) {
    if (row.deletedAt === null) continue;
    items.push({ ...row, deletedAt: row.deletedAt, purgeAt: purgeTime(row.deletedAt) });
  }
  const last = items[items.length - 1];
  return {
    items,
    nextCursor: rows.length > limit && last ? encodeCursor(last.deletedAt, last.id) : null,
  };
}

/**
 * Brings a deleted letter back by restoring its draft post from the trash (a draft again, as for
 * any restored post). A letter that is not in the trash gives `not_found`, so a second restore is
 * safe. Person only, with the right to restore posts.
 */
export async function restoreNewsletterDraft(db: Db, actor: Actor, id: string): Promise<void> {
  assertAllowed(actor, "agents.run");
  if (actor.type !== "user") {
    throw new CoreError("not_allowed", "Only a person can restore a letter.");
  }
  const [row] = await db
    .select({ postId: newsletterDrafts.postId })
    .from(newsletterDrafts)
    .innerJoin(posts, and(eq(posts.id, newsletterDrafts.postId), isNotNull(posts.deletedAt)))
    .where(eq(newsletterDrafts.id, id))
    .limit(1);
  if (!row) throw new CoreError("not_found", "This letter is not in the trash.");
  await restorePost(db, actor, row.postId);
  await activityInsert(db, actor, {
    action: "newsletter.draft_restored",
    targetType: "post",
    targetId: row.postId,
    details: { draftId: id },
  });
}

const EMPTY_STEP = 50;

/**
 * Removes every deleted letter now, with its draft post, instead of waiting for the 30 days
 * (D-129). This cannot be undone, so only a person with the right to delete posts can do it, and
 * never a key or an agent. It is the same removal that the clock does after 30 days (`purgeTrash`),
 * for the posts that belong to a letter. Other posts in the trash are not touched. Each one removed
 * is written to the activity log with the person's name. A letter restored a moment ago is kept.
 * Safe to run twice. Returns how many it removed and whether more are left.
 */
export async function emptyLetterTrash(
  db: Db,
  actor: Actor,
): Promise<{ removed: number; more: boolean }> {
  assertAllowed(actor, "agents.run");
  if (actor.type !== "user" || decide(actor, "posts.edit_any") !== "allow") {
    throw new CoreError("not_allowed", "Only a person can empty the trash.");
  }
  let removed = 0;
  while (removed < EMPTY_TRASH_LIMIT) {
    const batch = await db
      .select({ draftId: newsletterDrafts.id, postId: posts.id, status: posts.status })
      .from(newsletterDrafts)
      .innerJoin(posts, and(eq(posts.id, newsletterDrafts.postId), isNotNull(posts.deletedAt)))
      .orderBy(posts.deletedAt)
      .limit(Math.min(EMPTY_STEP, EMPTY_TRASH_LIMIT - removed));
    if (batch.length === 0) return { removed, more: false };
    for (const row of batch) {
      // `deleted_at is not null` again: a letter restored a moment ago must never be removed.
      const [gone] = await db.batch([
        db
          .delete(posts)
          .where(and(eq(posts.id, row.postId), sql`${posts.deletedAt} is not null`))
          .returning({ id: posts.id }),
      ]);
      if (gone.length === 0) continue;
      await db.delete(newsletterDrafts).where(eq(newsletterDrafts.postId, row.postId));
      await activityInsert(db, actor, {
        action: "newsletter.draft_emptied",
        targetType: "post",
        targetId: row.postId,
        details: { draftId: row.draftId, status: row.status },
      });
      removed += 1;
    }
  }
  const [left] = await db
    .select({ id: newsletterDrafts.id })
    .from(newsletterDrafts)
    .innerJoin(posts, and(eq(posts.id, newsletterDrafts.postId), isNotNull(posts.deletedAt)))
    .limit(1);
  return { removed, more: left !== undefined };
}

/**
 * Deletes one deleted letter and its draft post for good, now (D-132). Only a person with the
 * right to delete posts, and never a key or an agent. A letter that is not in the trash gives
 * `not_found`, so a second press is safe and a live letter can never be removed here. The removal
 * is written to the activity log with the person's name.
 */
export async function deleteLetterForGood(db: Db, actor: Actor, id: string): Promise<void> {
  assertAllowed(actor, "agents.run");
  if (actor.type !== "user" || decide(actor, "posts.edit_any") !== "allow") {
    throw new CoreError("not_allowed", "Only a person can delete a letter for good.");
  }
  const [row] = await db
    .select({ postId: newsletterDrafts.postId, status: posts.status })
    .from(newsletterDrafts)
    .innerJoin(posts, and(eq(posts.id, newsletterDrafts.postId), isNotNull(posts.deletedAt)))
    .where(eq(newsletterDrafts.id, id))
    .limit(1);
  if (!row) throw new CoreError("not_found", "This letter is not in the trash.");
  // `deleted_at is not null` again: a letter restored a moment ago must never be removed.
  const [gone] = await db.batch([
    db
      .delete(posts)
      .where(and(eq(posts.id, row.postId), sql`${posts.deletedAt} is not null`))
      .returning({ id: posts.id }),
  ]);
  if (gone.length === 0) throw new CoreError("not_found", "This letter is not in the trash.");
  await db.delete(newsletterDrafts).where(eq(newsletterDrafts.postId, row.postId));
  await activityInsert(db, actor, {
    action: "newsletter.draft_removed",
    targetType: "post",
    targetId: row.postId,
    details: { draftId: id, status: row.status },
  });
}
