import { and, type Db, eq, posts, sql } from "@altpress/db";
import { activityInsert } from "./activity";
import type { Actor } from "./permissions";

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
      publishedAt: now,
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
  return true;
}
