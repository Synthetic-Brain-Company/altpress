import { and, type Db, eq, isNull, issues, posts, sql, subscribers } from "@altpress/db";
import { activityInsert } from "./activity";
import { CoreError } from "./errors";
import type { Actor } from "./permissions";

export type IssueRecord = typeof issues.$inferSelect;

function conflict(message: string): CoreError {
  return new CoreError("conflict", message);
}

/** What is said when someone tries to email a sample post (D-151). It is a fact about the post, not the reader. */
export const SAMPLE_NOT_EMAILED =
  "This is a sample post, so it is never emailed. Write your own post to send, or remove the samples first.";

/**
 * A sample post is never emailed, not as an issue, not as a request from a key and not as a test
 * (D-151). This is the one check. A post that does not exist, or is in the trash, is left to the
 * checks that come after, so this never says anything about a post the caller cannot see.
 */
export async function assertNotSample(db: Db, postId: string): Promise<void> {
  const [post] = await db
    .select({ isSample: posts.isSample })
    .from(posts)
    .where(and(eq(posts.id, postId), isNull(posts.deletedAt)))
    .limit(1);
  if (post?.isSample) throw conflict(SAMPLE_NOT_EMAILED);
}

/**
 * The facts about the post and the readers that must hold before an issue may be queued. It never
 * changes anything. The approval step calls it too, so a person is not asked to approve a send that
 * could not happen. Returns the post and how many confirmed readers there are.
 */
export async function assertQueueable(
  db: Db,
  postId: string,
): Promise<{ title: string; subtitle: string; content: string; readers: number }> {
  await assertNotSample(db, postId);
  const [post] = await db
    .select({
      title: posts.title,
      subtitle: posts.subtitle,
      content: posts.content,
      status: posts.status,
      kind: posts.kind,
    })
    .from(posts)
    .where(and(eq(posts.id, postId), isNull(posts.deletedAt)))
    .limit(1);
  if (post?.kind !== "post") throw new CoreError("not_found", "No post has this ID.");
  if (post.status !== "published") {
    throw conflict("Publish this post first. Only a live post can be emailed.");
  }
  const [existing] = await db
    .select({ id: issues.id })
    .from(issues)
    .where(eq(issues.postId, postId))
    .limit(1);
  if (existing) throw conflict("This post was already emailed, or its email is on the way.");
  const [counted] = await db
    .select({ total: sql<number>`count(*)` })
    .from(subscribers)
    .where(eq(subscribers.status, "confirmed"));
  const readers = Number(counted?.total ?? 0);
  if (readers === 0) throw conflict("No reader has confirmed yet, so there is nobody to email.");
  return { title: post.title, subtitle: post.subtitle, content: post.content, readers };
}

export interface QueueInput {
  postId: string;
  scheduledFor: Date | null;
  /** Who asked. For an approved request this is the key, while `actor` is the person who approved. */
  requestedBy: { type: "user" | "agent_key"; id: string };
  approvalId?: string;
  idempotencyKey?: string;
  /** The topic the issue goes to (`topics.id`). */
  topicId?: string;
}

/**
 * Saves the decision to email a post. Like `applyPublish`, the caller must have passed the approval
 * gate first. It sends nothing: the send starts from this row. The unique post ID means two asks at
 * once cannot both win.
 */
export async function queueIssue(db: Db, actor: Actor, input: QueueInput): Promise<IssueRecord> {
  await assertQueueable(db, input.postId);
  const now = new Date();
  let row: IssueRecord | undefined;
  try {
    [row] = await db
      .insert(issues)
      .values({
        postId: input.postId,
        topicId: input.topicId ?? null,
        scheduledFor: input.scheduledFor,
        requestedByType: input.requestedBy.type,
        requestedById: input.requestedBy.id,
        approvalId: input.approvalId ?? null,
        idempotencyKey: input.idempotencyKey ?? null,
        createdAt: now,
        updatedAt: now,
      })
      .returning();
  } catch (caught) {
    if (caught instanceof Error && /UNIQUE/i.test(`${caught.message} ${String(caught.cause)}`)) {
      throw conflict("This post was already emailed, or its email is on the way.");
    }
    throw caught;
  }
  if (!row) throw new Error("The issue was not saved.");
  await activityInsert(db, actor, {
    action: "issue.queued",
    targetType: "issue",
    targetId: row.id,
    details: {
      postId: input.postId,
      scheduledFor: input.scheduledFor?.toISOString() ?? null,
      ...(input.topicId ? { topicId: input.topicId } : {}),
      ...(input.approvalId ? { approvalId: input.approvalId } : {}),
    },
  });
  return row;
}
