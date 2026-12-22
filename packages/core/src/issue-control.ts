import { and, type Db, eq, inArray, issues, posts } from "@altpress/db";
import { activityInsert } from "./activity";
import { CoreError } from "./errors";
import { type IssueItem, item } from "./issues";
import { type Actor, assertAllowed } from "./permissions";

/**
 * The part of an issue's `SendLock` that cancel and retry need. The lock is the one place that
 * knows whether the send has begun, so it has the last word: a cancel cannot slip in once the
 * email is on its way.
 */
export interface IssueLock {
  /** True if the send is now stopped for good. False if it already began, so it cannot be stopped. */
  cancel(): Promise<boolean>;
  /** Lets a stopped send go on, for a person's "try again". */
  reopen(): Promise<void>;
}

/** Only a person who may send (an Owner or an Editor) may stop or restart a send. Never a key. */
function assertPerson(actor: Actor): void {
  assertAllowed(actor, "issues.send");
  if (actor.type !== "user") {
    throw new CoreError("not_allowed", "You do not have permission to do this.");
  }
}

async function loadIssue(db: Db, issueId: string) {
  const [row] = await db
    .select({ row: issues, title: posts.title })
    .from(issues)
    .innerJoin(posts, eq(posts.id, issues.postId))
    .where(eq(issues.id, issueId))
    .limit(1);
  if (!row) throw new CoreError("not_found", "No issue has this ID.");
  return row;
}

function conflict(message: string): CoreError {
  return new CoreError("conflict", message);
}

/**
 * Stops an email that has not begun to go out, such as one waiting for its send time. It asks the
 * lock first: if the send already began, nothing changes. A cancelled issue is a `failed` row with
 * `cancelledAt` set, and the API calls it `cancelled`. Asking again is safe.
 */
export async function cancelIssue(
  db: Db,
  actor: Actor,
  issueId: string,
  lock: IssueLock,
): Promise<IssueItem> {
  assertPerson(actor);
  const { row, title } = await loadIssue(db, issueId);
  if (row.status === "sent") throw conflict("This email was already sent.");
  if (row.status === "failed") {
    throw conflict(
      row.cancelledAt
        ? "This send was already cancelled."
        : "This send already stopped, so there is nothing to cancel.",
    );
  }
  if (!(await lock.cancel())) {
    throw conflict("The email is already going out, so it cannot be cancelled.");
  }
  const now = new Date();
  const [changed] = await db
    .update(issues)
    .set({ status: "failed", failure: "", cancelledAt: now, updatedAt: now })
    .where(and(eq(issues.id, issueId), inArray(issues.status, ["queued", "sending"])))
    .returning();
  if (!changed) throw conflict("This send just ended. Reload the page to see how.");
  await activityInsert(db, actor, {
    action: "issue.cancelled",
    targetType: "issue",
    targetId: issueId,
  });
  return item(changed, title);
}

/**
 * Starts a failed or cancelled send again, as a new try. It does not make a new issue: the post is
 * still emailed once, and the send picks up where it stopped. If an earlier try may have sent the
 * email, the run asks Resend before it sends, as it does after any retry. The caller starts the run
 * with the returned `attempt`.
 */
export async function retryIssue(
  db: Db,
  actor: Actor,
  issueId: string,
  lock: IssueLock,
): Promise<{ issue: IssueItem; attempt: number }> {
  assertPerson(actor);
  const { row, title } = await loadIssue(db, issueId);
  if (row.status === "sent") throw conflict("This email was already sent.");
  if (row.status !== "failed") {
    throw conflict("This send has not stopped, so there is nothing to try again.");
  }
  await lock.reopen();
  const [changed] = await db
    .update(issues)
    .set({
      status: "queued",
      failure: "",
      cancelledAt: null,
      attempt: row.attempt + 1,
      updatedAt: new Date(),
    })
    .where(
      and(eq(issues.id, issueId), eq(issues.status, "failed"), eq(issues.attempt, row.attempt)),
    )
    .returning();
  if (!changed) throw conflict("This send changed while you looked. Reload the page to see how.");
  await activityInsert(db, actor, {
    action: "issue.retried",
    targetType: "issue",
    targetId: issueId,
    details: { attempt: changed.attempt },
  });
  return { issue: item(changed, title), attempt: changed.attempt };
}
