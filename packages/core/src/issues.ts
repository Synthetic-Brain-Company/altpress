import type { KeyRing } from "@altpress/crypto";
import { and, type Db, desc, eq, type IssueStatus, issues, posts, sql } from "@altpress/db";
import { type ApprovalRecord, gate } from "./approvals";
import { decodeCursor, encodeCursor } from "./cursor";
import {
  type ClickCounts,
  type LinkReportRow,
  loadClickCounts,
  loadLinkReport,
  NO_CLICKS,
} from "./email-links";
import { loadContactConfig, loadPostalAddress, loadSendingConfig } from "./email-settings";
import { CoreError } from "./errors";
import { type DeliveryCounts, loadDeliveryCounts, NO_DELIVERY } from "./issue-mail";
import { assertNotSample, assertQueueable, type IssueRecord, queueIssue } from "./issue-queue";
import { type Actor, assertAllowed, decide } from "./permissions";
import { postPreview } from "./posts";
import { checkedScheduleTime } from "./publish";
import { resolveTopicId } from "./topics";

const DEFAULT_PAGE_SIZE = 50;
const MAX_PAGE_SIZE = 100;
const MAX_KEY_LENGTH = 200;
// biome-ignore lint/suspicious/noControlCharactersInRegex: this is the check for them.
const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f]/;

/** An issue as the dashboard and the API may show it. */
export interface IssueItem {
  id: string;
  postId: string;
  postTitle: string;
  /** `cancelled` is a send that a person stopped. The table keeps it as `failed`. */
  status: IssueStatus | "cancelled";
  /** Empty means "as soon as the send starts". */
  scheduledFor: Date | null;
  /** When the email was handed to Resend. Empty until then. */
  sentAt: Date | null;
  /** How many confirmed readers there were at that moment. Empty until then. */
  recipientCount: number | null;
  /** One plain sentence about why the send failed. Empty unless it failed. */
  failure: string;
  /**
   * What Resend reported about the emails of this issue (D-086). Only the list has it (all 0 until
   * Resend reports). The answers that make or change one issue do not.
   */
  delivery?: DeliveryCounts;
  /** Clicks on the links of this email, counted by our own redirect (D-091). Only the list has it. */
  clicks?: ClickCounts;
  createdAt: Date;
}

export function item(
  row: IssueRecord,
  postTitle: string,
  delivery?: DeliveryCounts,
  clicks?: ClickCounts,
): IssueItem {
  return {
    id: row.id,
    postId: row.postId,
    postTitle,
    status: row.status === "failed" && row.cancelledAt ? "cancelled" : row.status,
    scheduledFor: row.scheduledFor,
    sentAt: row.sentAt,
    recipientCount: row.recipientCount,
    failure: row.failure,
    ...(delivery ? { delivery } : {}),
    ...(clicks ? { clicks } : {}),
    createdAt: row.createdAt,
  };
}

export type SendIssueResult =
  { outcome: "queued"; issue: IssueItem } | { outcome: "waiting"; approval: ApprovalRecord };

/**
 * Asks to email a live post to the confirmed readers. The approval gate decides, as for publishing:
 * - an Owner or Editor: the send is queued at once. The dashboard's own confirm step is their yes.
 * - a key with `send:request`: nothing is queued. A request waits for a person.
 * - anyone else: refused.
 * This only records the decision. The send itself starts from the queued issue. A post is emailed
 * at most once. Asking again with the same Idempotency-Key gives back the same issue.
 */
export async function sendIssue(
  db: Db,
  ring: KeyRing,
  actor: Actor,
  postId: string,
  options: { scheduledAt?: unknown; idempotencyKey?: string; topicId?: unknown } = {},
): Promise<SendIssueResult> {
  // Someone who could never send, even in the best case, learns nothing about the post.
  if (decide(actor, "issues.send") === "deny" || actor.type === "system") {
    throw new CoreError("not_allowed", "You do not have permission to do this.");
  }
  const key = options.idempotencyKey;
  if (
    key !== undefined &&
    (key.length === 0 || key.length > MAX_KEY_LENGTH || CONTROL_CHARACTERS.test(key))
  ) {
    throw new CoreError("invalid_input", "The Idempotency-Key is not valid.", "idempotencyKey");
  }
  if (key !== undefined) {
    const [again] = await db
      .select({ row: issues, title: posts.title })
      .from(issues)
      .innerJoin(posts, eq(posts.id, issues.postId))
      .where(and(eq(issues.requestedById, actor.id), eq(issues.idempotencyKey, key)))
      .limit(1);
    if (again) return { outcome: "queued", issue: item(again.row, again.title) };
  }

  // A sample post is refused before anything else is asked, so the answer is the same on a site
  // that has not connected Resend yet (D-151).
  await assertNotSample(db, postId);
  const at = options.scheduledAt === undefined ? null : checkedScheduleTime(options.scheduledAt);
  // The key, the segment and the sender address must be saved before anything is asked or queued.
  const [sending, contact] = await Promise.all([
    loadSendingConfig(db, ring),
    loadContactConfig(db, ring),
  ]);
  if (!sending || !contact) {
    throw new CoreError(
      "conflict",
      "Connect Resend, choose a segment and set a sender address in Settings, Email sending, first.",
    );
  }
  // Email law in many places asks for the sender's postal address in every email to readers.
  if ((await loadPostalAddress(db)) === "") {
    throw new CoreError(
      "conflict",
      "Add your postal address in Settings, Email sending, first. It is printed in every email to readers.",
    );
  }
  const post = await assertQueueable(db, postId);
  // Every email goes to one topic, so Resend checks what each reader asked for.
  const topicId = await resolveTopicId(db, options.topicId);

  const outcome = await gate(db, actor, "issues.send", {
    targetType: "post",
    targetId: postId,
    title: post.title,
    willHappen: `Email "${post.title}" to ${post.readers} confirmed ${post.readers === 1 ? "reader" : "readers"}${at ? ` on ${at.toUTCString()}` : ""}.`,
    preview: postPreview(post),
    scheduledFor: at ?? undefined,
    topicId,
  });
  if (outcome.outcome === "waiting") return { outcome: "waiting", approval: outcome.approval };

  const row = await queueIssue(db, actor, {
    postId,
    topicId,
    scheduledFor: at,
    requestedBy: { type: "user", id: actor.id },
    idempotencyKey: key,
  });
  return { outcome: "queued", issue: item(row, post.title) };
}

/** Anyone who may read posts may read issues, except an Author. */
function assertMayReadIssues(actor: Actor): void {
  assertAllowed(actor, "posts.read");
  if (actor.type === "user" && actor.role === "author") {
    throw new CoreError("not_allowed", "You do not have permission to do this.");
  }
}

/** One issue with its delivery and click numbers and each of its links (D-167). */
export interface IssueReport {
  issue: IssueItem;
  links: LinkReportRow[];
}

/** The report of one issue. Same permission as the list. An ID that no issue has is `not_found`. */
export async function getIssueReport(db: Db, actor: Actor, id: string): Promise<IssueReport> {
  assertMayReadIssues(actor);
  const [found] = await db
    .select({ row: issues, title: posts.title })
    .from(issues)
    .innerJoin(posts, eq(posts.id, issues.postId))
    .where(eq(issues.id, id));
  if (!found) throw new CoreError("not_found", "No email has this ID.");
  const delivery = await loadDeliveryCounts(db, [id]);
  const clicks = await loadClickCounts(db, [id]);
  return {
    issue: item(
      found.row,
      found.title,
      delivery.get(id) ?? NO_DELIVERY,
      clicks.get(id) ?? NO_CLICKS,
    ),
    links: await loadLinkReport(db, id),
  };
}

/**
 * The issues, newest first, a page at a time. Anyone who may read posts may read this list.
 * `postId` shows only the issue of one post (there is at most one).
 */
export async function listIssues(
  db: Db,
  actor: Actor,
  options: { cursor?: string; limit?: number; postId?: string } = {},
): Promise<{ items: IssueItem[]; nextCursor: string | null }> {
  assertMayReadIssues(actor);
  const limit = Math.min(
    Math.max(Math.trunc(options.limit ?? DEFAULT_PAGE_SIZE), 1),
    MAX_PAGE_SIZE,
  );
  const after = options.cursor ? decodeCursor(options.cursor) : null;
  const rows = await db
    .select({ row: issues, title: posts.title })
    .from(issues)
    .innerJoin(posts, eq(posts.id, issues.postId))
    .where(
      and(
        options.postId === undefined ? undefined : eq(issues.postId, options.postId),
        after
          ? sql`(${issues.createdAt} < ${after.at} or (${issues.createdAt} = ${after.at} and ${issues.id} < ${after.id}))`
          : undefined,
      ),
    )
    .orderBy(desc(issues.createdAt), desc(issues.id))
    .limit(limit + 1);
  const page = rows.slice(0, limit);
  const last = page[page.length - 1];
  const delivery = await loadDeliveryCounts(
    db,
    page.map((entry) => entry.row.id),
  );
  const clicks = await loadClickCounts(
    db,
    page.map((entry) => entry.row.id),
  );
  return {
    items: page.map((entry) =>
      item(
        entry.row,
        entry.title,
        delivery.get(entry.row.id) ?? NO_DELIVERY,
        clicks.get(entry.row.id) ?? NO_CLICKS,
      ),
    ),
    nextCursor: rows.length > limit && last ? encodeCursor(last.row.createdAt, last.row.id) : null,
  };
}
