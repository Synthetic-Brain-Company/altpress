import { type Db, eq, issues, newsletterDrafts, posts } from "@altpress/db";
import { activityInsert } from "./activity";
import { CoreError } from "./errors";
import { type Actor, assertAllowed } from "./permissions";
import { deletePost } from "./posts";

// This file is for a person's delete only. It is apart from `newsletter-drafts.ts` on purpose: that
// file is what the Newsletter writing agent uses, and it must have no way to delete (D-117, D-121).
// The agents package never imports this file, and a test checks it.

/**
 * Deletes a letter: its record (the suggested lines are gone for good) and its draft post, which
 * goes to the trash for 30 days like any deleted post. Only a person with the right to delete
 * posts, and never a key. A letter that was sent, or whose post is live or scheduled, is refused
 * (`conflict`): a post that readers can see is deleted from the posts list, not from here. If the
 * post is already in the trash or gone, only the record is removed. A second try after a failure
 * finishes the job.
 */
export async function deleteNewsletterDraft(db: Db, actor: Actor, id: string): Promise<void> {
  assertAllowed(actor, "agents.run");
  if (actor.type !== "user") {
    throw new CoreError("not_allowed", "Only a person can delete a letter.");
  }
  const [row] = await db
    .select({
      postId: newsletterDrafts.postId,
      status: posts.status,
      deletedAt: posts.deletedAt,
      postExists: posts.id,
    })
    .from(newsletterDrafts)
    .leftJoin(posts, eq(posts.id, newsletterDrafts.postId))
    .where(eq(newsletterDrafts.id, id))
    .limit(1);
  if (!row) throw new CoreError("not_found", "This newsletter draft does not exist.");
  const live = row.postExists !== null && row.deletedAt === null;
  if (live) {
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
    await deletePost(db, actor, row.postId);
  }
  await db.batch([
    db.delete(newsletterDrafts).where(eq(newsletterDrafts.id, id)),
    activityInsert(db, actor, {
      action: "newsletter.draft_deleted",
      targetType: "post",
      targetId: row.postId,
      details: { draftId: id, postDeleted: live },
    }),
  ]);
}
