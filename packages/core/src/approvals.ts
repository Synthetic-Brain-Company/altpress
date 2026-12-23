import {
  type ApprovalStatus,
  and,
  approvalRequests,
  type Db,
  desc,
  eq,
  gt,
  sql,
} from "@altpress/db";
import { generateId } from "@altpress/ids";
import { activityInsert, actorNames } from "./activity";
import { CoreError } from "./errors";
import { assertQueueable, queueIssue } from "./issue-queue";
import { type Action, type Actor, assertAllowed, type DecideContext, decide } from "./permissions";
import { applyPublish, applySchedule } from "./publish";
import { resolveTopicId } from "./topics";

/** The actions that wait for a person when a key asks (CLAUDE.md > Hard rules 2). More come with each feature. */
export const GATED_ACTIONS = ["posts.publish", "issues.send"] as const satisfies readonly Action[];
export type GatedAction = (typeof GATED_ACTIONS)[number];

const DEFAULT_PAGE_SIZE = 50;
const MAX_PAGE_SIZE = 100;
const EXPIRES_AFTER_MS = 7 * 86_400_000;
const MAX_TITLE_LENGTH = 200;
const MAX_WILL_HAPPEN_LENGTH = 500;
const MAX_PREVIEW_LENGTH = 4000;
const TARGET_PATTERN = /^[a-z][a-z0-9_]{0,29}$/;
const TARGET_ID_PATTERN = /^[0-9A-Za-z_-]{1,64}$/;
// biome-ignore lint/suspicious/noControlCharactersInRegex: this is the check for them.
const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f]/;
// A preview may hold line breaks and tabs, but no other control character.
// biome-ignore lint/suspicious/noControlCharactersInRegex: this is the check for them.
const PREVIEW_CONTROL_CHARACTERS = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;

/** An approval request as the dashboard and the API may show it. */
export interface ApprovalRecord {
  id: string;
  kind: string;
  /** `expired` is a waiting request that ran out. It is worked out when read, never stored. */
  status: ApprovalStatus | "expired";
  targetType: string;
  targetId: string;
  title: string;
  willHappen: string;
  preview: string;
  requestedByType: "user" | "agent_key";
  requestedById: string;
  /** The name of the person or key that asked, when we still have it. */
  requestedByName: string | null;
  /** For a request to publish: the time the post goes live once approved. Null means at once. */
  scheduledFor: Date | null;
  decidedAt: Date | null;
  createdAt: Date;
  expiresAt: Date;
}

export interface ApprovalInput {
  targetType: string;
  targetId: string;
  /** A short line, such as the post's title. */
  title: string;
  /** One sentence: what happens if the person approves. */
  willHappen: string;
  /** The text the person should read before approving. It is untrusted and shown as plain text. */
  preview?: string;
  /** For a request to publish: when the post should go live. Left out means at once. */
  scheduledFor?: Date;
  /** For a request to email a post: the topic it goes to (`topics.id`). */
  topicId?: string;
}

export type GateResult = { outcome: "allowed" } | { outcome: "waiting"; approval: ApprovalRecord };

function invalid(message: string, field: string): CoreError {
  return new CoreError("invalid_input", message, field);
}

function checked(value: unknown, field: string, max: number, pattern?: RegExp): string {
  if (typeof value !== "string") throw invalid(`The ${field} must be text.`, field);
  const text = value.trim();
  if (text.length === 0) throw invalid(`The ${field} cannot be empty.`, field);
  if (text.length > max) throw invalid(`The ${field} can be at most ${max} characters.`, field);
  if (CONTROL_CHARACTERS.test(text))
    throw invalid(`The ${field} cannot hold control characters.`, field);
  if (pattern && !pattern.test(text)) throw invalid(`The ${field} is not valid.`, field);
  return text;
}

function toRecord(
  row: typeof approvalRequests.$inferSelect,
  names: Map<string, string>,
  now: Date,
): ApprovalRecord {
  return {
    id: row.id,
    kind: row.kind,
    status: row.status === "waiting" && row.expiresAt <= now ? "expired" : row.status,
    targetType: row.targetType,
    targetId: row.targetId,
    title: row.title,
    willHappen: row.willHappen,
    preview: row.preview,
    requestedByType: row.requestedByType,
    requestedById: row.requestedById,
    requestedByName: names.get(row.requestedById) ?? null,
    scheduledFor: row.scheduledFor,
    decidedAt: row.decidedAt,
    createdAt: row.createdAt,
    expiresAt: row.expiresAt,
  };
}

async function oneRecord(db: Db, id: string): Promise<ApprovalRecord> {
  const [row] = await db
    .select()
    .from(approvalRequests)
    .where(eq(approvalRequests.id, id))
    .limit(1);
  if (!row) throw new CoreError("not_found", "No approval request has this ID.");
  const names = await actorNames(db, [
    { actorType: row.requestedByType, actorId: row.requestedById },
  ]);
  return toRecord(row, names, new Date());
}

/**
 * The one gate. Every gated action asks here before it runs.
 * - A person with the right role: `allowed`. The dashboard's own confirm step is their approval.
 * - A key with the right scope: nothing runs. A request is saved and the answer is `waiting`.
 * - Anyone else: refused.
 * Asking twice for the same thing while it waits gives back the same request.
 */
export async function gate(
  db: Db,
  actor: Actor,
  action: GatedAction,
  request: ApprovalInput,
  context: DecideContext = {},
): Promise<GateResult> {
  const decision = decide(actor, action, context);
  if (decision === "allow") return { outcome: "allowed" };
  if (decision !== "needs_approval" || actor.type === "system") {
    throw new CoreError("not_allowed", "You do not have permission to do this.");
  }

  const targetType = checked(request.targetType, "targetType", 30, TARGET_PATTERN);
  const targetId = checked(request.targetId, "targetId", 64, TARGET_ID_PATTERN);
  const title = checked(request.title, "title", MAX_TITLE_LENGTH);
  const willHappen = checked(request.willHappen, "willHappen", MAX_WILL_HAPPEN_LENGTH);
  const preview = (request.preview ?? "").trim();
  if (preview.length > MAX_PREVIEW_LENGTH) {
    throw invalid(`The preview can be at most ${MAX_PREVIEW_LENGTH} characters.`, "preview");
  }
  if (PREVIEW_CONTROL_CHARACTERS.test(preview)) {
    throw invalid("The preview cannot hold control characters.", "preview");
  }

  const now = new Date();
  const scheduledFor = request.scheduledFor ?? null;
  // The same person or key asking again for the same thing, with another time, replaces the older ask.
  await db
    .update(approvalRequests)
    .set({ status: "rejected", decidedAt: now })
    .where(
      and(
        eq(approvalRequests.kind, action),
        eq(approvalRequests.targetType, targetType),
        eq(approvalRequests.targetId, targetId),
        eq(approvalRequests.requestedById, actor.id),
        eq(approvalRequests.status, "waiting"),
        scheduledFor
          ? sql`${approvalRequests.scheduledFor} is not ${scheduledFor.getTime()}`
          : sql`${approvalRequests.scheduledFor} is not null`,
      ),
    );
  const [same] = await db
    .select({ id: approvalRequests.id })
    .from(approvalRequests)
    .where(
      and(
        eq(approvalRequests.kind, action),
        eq(approvalRequests.targetType, targetType),
        eq(approvalRequests.targetId, targetId),
        eq(approvalRequests.requestedById, actor.id),
        eq(approvalRequests.status, "waiting"),
        gt(approvalRequests.expiresAt, now),
      ),
    )
    .limit(1);
  if (same) return { outcome: "waiting", approval: await oneRecord(db, same.id) };

  const id = generateId("apr");
  await db.batch([
    db.insert(approvalRequests).values({
      id,
      kind: action,
      targetType,
      targetId,
      title,
      willHappen,
      preview,
      scheduledFor,
      topicId: request.topicId ?? null,
      requestedByType: actor.type,
      requestedById: actor.id,
      expiresAt: new Date(now.getTime() + EXPIRES_AFTER_MS),
    }),
    activityInsert(db, actor, {
      action: "approval.requested",
      targetType: "approval",
      targetId: id,
      details: { kind: action },
    }),
  ]);
  return { outcome: "waiting", approval: await oneRecord(db, id) };
}

/**
 * Closes the waiting requests for one thing, so that nobody can approve what they did not see.
 * Used when the thing changes (an edit) or goes away (a delete). A closed request shows as
 * rejected, with no person as its decider. Returns how many were closed.
 */
export async function cancelWaiting(
  db: Db,
  kind: GatedAction,
  targetType: string,
  targetId: string,
): Promise<number> {
  const closed = await db
    .update(approvalRequests)
    .set({ status: "rejected", decidedAt: new Date() })
    .where(
      and(
        eq(approvalRequests.kind, kind),
        eq(approvalRequests.targetType, targetType),
        eq(approvalRequests.targetId, targetId),
        eq(approvalRequests.status, "waiting"),
      ),
    )
    .returning({ id: approvalRequests.id });
  return closed.length;
}

// A cursor is the time and ID of the last request on the page. It is only ever made and read here.
function encodeCursor(at: Date, id: string): string {
  return btoa(`${at.getTime()}:${id}`).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function decodeCursor(cursor: string): { at: number; id: string } {
  try {
    const text = atob(cursor.replace(/-/g, "+").replace(/_/g, "/"));
    const match = /^(\d{1,15}):([0-9A-Za-z_]+)$/.exec(text);
    if (match) return { at: Number(match[1]), id: match[2] as string };
  } catch {
    // Falls through to the refusal below.
  }
  throw invalid("This page link is not valid. Start from the first page.", "cursor");
}

/**
 * Lists approval requests, newest first. `waiting` is the queue (not expired). A key sees only its own.
 * `counts.waiting` is the number in the queue for this caller.
 */
export async function listApprovals(
  db: Db,
  actor: Actor,
  options: { status?: string; cursor?: string; limit?: number } = {},
): Promise<{ items: ApprovalRecord[]; nextCursor: string | null; counts: { waiting: number } }> {
  assertAllowed(actor, "approvals.read");
  const limit = Math.min(
    Math.max(Math.trunc(options.limit ?? DEFAULT_PAGE_SIZE), 1),
    MAX_PAGE_SIZE,
  );
  const status = options.status ?? "waiting";
  if (!["waiting", "approved", "rejected", "all"].includes(status)) {
    throw invalid("The status must be waiting, approved, rejected or all.", "status");
  }
  const after = options.cursor ? decodeCursor(options.cursor) : null;
  const now = new Date();

  const own = actor.type === "agent_key" ? eq(approvalRequests.requestedById, actor.id) : undefined;
  const waitingNow = and(
    eq(approvalRequests.status, "waiting"),
    gt(approvalRequests.expiresAt, now),
  );
  const where = and(
    own,
    status === "waiting"
      ? waitingNow
      : status === "all"
        ? undefined
        : eq(approvalRequests.status, status as ApprovalStatus),
    after
      ? sql`(${approvalRequests.createdAt} < ${after.at} or (${approvalRequests.createdAt} = ${after.at} and ${approvalRequests.id} < ${after.id}))`
      : undefined,
  );

  const [rows, counted] = await Promise.all([
    db
      .select()
      .from(approvalRequests)
      .where(where)
      .orderBy(desc(approvalRequests.createdAt), desc(approvalRequests.id))
      .limit(limit + 1),
    db.select({ total: sql<number>`count(*)` }).from(approvalRequests).where(and(own, waitingNow)),
  ]);

  const page = rows.slice(0, limit);
  const names = await actorNames(
    db,
    page.map((row) => ({ actorType: row.requestedByType, actorId: row.requestedById })),
  );
  const items = page.map((row) => toRecord(row, names, now));
  const last = page[page.length - 1];
  return {
    items,
    nextCursor: rows.length > limit && last ? encodeCursor(last.createdAt, last.id) : null,
    counts: { waiting: Number(counted[0]?.total ?? 0) },
  };
}

/**
 * A person approves or rejects. Only a person with the role may (never a key). A request that
 * was decided before, or that ran out, is a conflict: it never changes twice.
 * Approving records the decision and then carries on with the action. So far that is publishing a
 * post. Rejecting never does anything else. The status check above lets only one decision win, so
 * the action runs at most once.
 */
export async function decideApproval(
  db: Db,
  actor: Actor,
  id: string,
  decision: "approved" | "rejected",
): Promise<ApprovalRecord> {
  assertAllowed(actor, "approvals.decide");
  if (actor.type !== "user")
    throw new CoreError("not_allowed", "You do not have permission to do this.");

  const now = new Date();
  const [row] = await db
    .select()
    .from(approvalRequests)
    .where(eq(approvalRequests.id, id))
    .limit(1);
  if (!row) throw new CoreError("not_found", "No approval request has this ID.");
  if (row.status !== "waiting" || row.expiresAt <= now) {
    throw new CoreError(
      "conflict",
      row.status === "waiting"
        ? "This request ran out after 7 days. Ask for it again."
        : "This request was already decided.",
    );
  }

  // A send that could not happen now (the post came down, nobody is left to email) is refused
  // before anything is decided, so the request stays open and the person can reject it.
  // A request made before topics existed has none. One topic on the site is then the answer.
  let sendTopicId: string | undefined;
  if (decision === "approved" && row.kind === "issues.send" && row.targetType === "post") {
    await assertQueueable(db, row.targetId);
    sendTopicId = await resolveTopicId(db, row.topicId ?? undefined);
  }

  // The `status = waiting` check in the update means two people deciding at once cannot both win.
  const changed = await db
    .update(approvalRequests)
    .set({ status: decision, decidedBy: actor.id, decidedAt: now })
    .where(and(eq(approvalRequests.id, id), eq(approvalRequests.status, "waiting")))
    .returning({ id: approvalRequests.id });
  if (changed.length === 0) throw new CoreError("conflict", "This request was already decided.");

  await activityInsert(db, actor, {
    action: decision === "approved" ? "approval.approved" : "approval.rejected",
    targetType: "approval",
    targetId: id,
    details: { kind: row.kind },
  });
  if (decision === "approved" && row.kind === "posts.publish" && row.targetType === "post") {
    // A request with a time in the future sets the schedule. If the time has passed by the day a
    // person approves, the post goes live now (the person agreed to publish it).
    if (row.scheduledFor && row.scheduledFor > now) {
      await applySchedule(db, actor, row.targetId, row.scheduledFor, { approvalId: id });
    } else {
      await applyPublish(db, actor, row.targetId, { approvalId: id });
    }
  }
  if (decision === "approved" && row.kind === "issues.send" && row.targetType === "post") {
    // Only the queue row is made here. The send itself starts from it. The key that asked is kept
    // as the requester, and the person who approved is the actor in the activity log.
    await queueIssue(db, actor, {
      postId: row.targetId,
      scheduledFor: row.scheduledFor && row.scheduledFor > now ? row.scheduledFor : null,
      requestedBy: { type: row.requestedByType, id: row.requestedById },
      approvalId: id,
      topicId: sendTopicId,
    });
  }
  return oneRecord(db, id);
}
