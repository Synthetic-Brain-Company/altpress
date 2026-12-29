import { and, type Db, eq, isNull, issues, newsletterDrafts, posts } from "@altpress/db";
import { activityInsert } from "./activity";
import { CoreError } from "./errors";
import { type Actor, assertAllowed } from "./permissions";
import { deletePost } from "./posts";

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
