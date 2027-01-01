import { activityEntries, and, type Db, eq, gt, isNull, posts, user } from "@altpress/db";
import { activityInsert } from "./activity";
import { CoreError } from "./errors";
import { SAMPLE_NOT_EMAILED } from "./issue-queue";
import { type Actor, assertAllowed } from "./permissions";

/** A person may send this many test emails in any one window (D-087). */
export const TEST_EMAIL_LIMIT = 10;
export const TEST_EMAIL_WINDOW_MS = 60 * 60 * 1000;

/** The person has used up their test emails. `retryAfterSeconds` is when one frees up. */
export class TestEmailLimitError extends Error {
  constructor(readonly retryAfterSeconds: number) {
    super("Too many test emails.");
    this.name = "TestEmailLimitError";
  }
}

/** What a test email is made from. `to` is the signed-in person's own address, never one they typed. */
export interface TestEmailJob {
  to: string;
  title: string;
  /** The subject line the writer chose. Empty means use the title. */
  emailSubject: string;
  /** The preview text the writer chose. Empty means use the start of the post. */
  emailPreview: string;
  slug: string;
  /** Tiptap JSON as text. */
  content: string;
}

/** The fields an email is made from. */
export type EmailPost = Omit<TestEmailJob, "to">;

async function loadEmailPost(db: Db, postId: string): Promise<EmailPost & { isSample: boolean }> {
  const [post] = await db
    .select({
      title: posts.title,
      emailSubject: posts.emailSubject,
      emailPreview: posts.emailPreview,
      slug: posts.slug,
      content: posts.content,
      kind: posts.kind,
      isSample: posts.isSample,
    })
    .from(posts)
    .where(and(eq(posts.id, postId), isNull(posts.deletedAt)))
    .limit(1);
  if (post?.kind !== "post") throw new CoreError("not_found", "No post has this ID.");
  return post;
}

/**
 * What the email preview screen shows: a post as an email, built but never sent. Only an Owner or
 * an Editor as a person, like a test email. It changes nothing, so it writes nothing to the
 * activity log. A draft and a sample post can be previewed, because nothing leaves the screen.
 */
export async function loadEmailPreview(db: Db, actor: Actor, postId: string): Promise<EmailPost> {
  assertAllowed(actor, "issues.send");
  if (actor.type !== "user") {
    throw new CoreError("not_allowed", "You do not have permission to do this.");
  }
  return loadEmailPost(db, postId);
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
  await assertUnderTestLimit(db, actor.id);
  const [person] = await db
    .select({ email: user.email })
    .from(user)
    .where(eq(user.id, actor.id))
    .limit(1);
  if (!person) throw new CoreError("not_found", "Your account could not be found.");
  const post = await loadEmailPost(db, postId);
  // A test email never reaches a reader, but a sample post is never emailed in any way (D-151).
  if (post.isSample) throw new CoreError("conflict", SAMPLE_NOT_EMAILED);
  await deliver({
    to: person.email,
    title: post.title,
    emailSubject: post.emailSubject,
    emailPreview: post.emailPreview,
    slug: post.slug,
    content: post.content,
  });
  await activityInsert(db, actor, {
    action: "issue.test_sent",
    targetType: "post",
    targetId: postId,
  });
}

/**
 * Counts the test emails this person sent in the last hour from the activity log (no new table,
 * no address kept). At the limit it throws, and says when the oldest one leaves the window. Two
 * calls at the same moment can both pass, so the limit is a guard against a loop or a slip, not
 * an exact count.
 */
async function assertUnderTestLimit(db: Db, personId: string): Promise<void> {
  const now = Date.now();
  const recent = await db
    .select({ at: activityEntries.at })
    .from(activityEntries)
    .where(
      and(
        eq(activityEntries.actorType, "user"),
        eq(activityEntries.actorId, personId),
        eq(activityEntries.action, "issue.test_sent"),
        gt(activityEntries.at, new Date(now - TEST_EMAIL_WINDOW_MS)),
      ),
    )
    .orderBy(activityEntries.at)
    .limit(TEST_EMAIL_LIMIT);
  const oldest = recent[0];
  if (recent.length < TEST_EMAIL_LIMIT || !oldest) return;
  const wait = Math.ceil((oldest.at.getTime() + TEST_EMAIL_WINDOW_MS - now) / 1000);
  throw new TestEmailLimitError(Math.max(wait, 1));
}
