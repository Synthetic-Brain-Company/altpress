import { and, type Db, eq, isNull, posts, user } from "@altpress/db";
import { activityInsert } from "./activity";
import { CoreError } from "./errors";
import { type Actor, assertAllowed } from "./permissions";

/** What a test email is made from. `to` is the signed-in person's own address, never one they typed. */
export interface TestEmailJob {
  to: string;
  title: string;
  slug: string;
  /** Tiptap JSON as text. */
  content: string;
}

/**
 * Lets a person see a post as an email, in their own inbox. Only an Owner or an Editor (a person
 * who may send), and only to their own address, so it can never reach a reader. A key is refused:
 * a test email does not go through approval, because it never leaves the writer. `deliver` makes
 * and sends the email. The activity log gets an entry after it worked, with no address in it.
 */
export async function sendTestEmail(
  db: Db,
  actor: Actor,
  postId: string,
  deliver: (job: TestEmailJob) => Promise<void>,
): Promise<void> {
  assertAllowed(actor, "issues.send");
  if (actor.type !== "user") {
    throw new CoreError("not_allowed", "You do not have permission to do this.");
  }
  const [person] = await db
    .select({ email: user.email })
    .from(user)
    .where(eq(user.id, actor.id))
    .limit(1);
  if (!person) throw new CoreError("not_found", "Your account could not be found.");
  const [post] = await db
    .select({ title: posts.title, slug: posts.slug, content: posts.content, kind: posts.kind })
    .from(posts)
    .where(and(eq(posts.id, postId), isNull(posts.deletedAt)))
    .limit(1);
  if (post?.kind !== "post") throw new CoreError("not_found", "No post has this ID.");
  await deliver({ to: person.email, title: post.title, slug: post.slug, content: post.content });
  await activityInsert(db, actor, {
    action: "issue.test_sent",
    targetType: "post",
    targetId: postId,
  });
}
