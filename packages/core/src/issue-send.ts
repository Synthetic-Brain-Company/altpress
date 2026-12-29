import { decryptSecret, type EncryptedValue, encryptSecret, type KeyRing } from "@altpress/crypto";
import {
  and,
  type Db,
  eq,
  inArray,
  isNull,
  issues,
  lt,
  posts,
  sql,
  subscribers,
} from "@altpress/db";
import { activityInsert } from "./activity";
import { broadcastFingerprint } from "./issue-mail";

const SYSTEM = { type: "system" } as const;
/** An issue that has waited this long in `queued` had no run start for it. The clock starts one. */
export const STALE_AFTER_MS = 10 * 60_000;
const MAX_STALE = 20;
const MAX_FAILURE_LENGTH = 300;

/** What a send run needs, read fresh each time. The post text is not kept between steps. */
export interface SendJob {
  issueId: string;
  scheduledFor: Date | null;
  title: string;
  /** The subject line the writer chose. Empty means use the title. */
  emailSubject: string;
  /** The preview text the writer chose. Empty means use the start of the post. */
  emailPreview: string;
  slug: string;
  /** Tiptap JSON as text. */
  content: string;
  /** Confirmed readers right now. */
  readers: number;
  hasBroadcast: boolean;
  /** The topic the issue goes to. Empty for an issue queued before topics existed. */
  topicId: string | null;
}

function context(rowId: string) {
  return { table: "issues", column: "broadcast", rowId };
}

/**
 * Reads the issue and its post for a send run.
 * - `done`: the issue is gone, it already ended (`sent` or `failed`), or this run belongs to an
 *   earlier try (a person tried again since). Nothing to do.
 * - `post_gone`: the post is no longer live, so it must not be emailed.
 */
export async function loadSendJob(
  db: Db,
  issueId: string,
  attempt = 0,
): Promise<SendJob | "done" | "post_gone"> {
  const [row] = await db
    .select({
      issue: issues,
      title: posts.title,
      emailSubject: posts.emailSubject,
      emailPreview: posts.emailPreview,
      slug: posts.slug,
      content: posts.content,
      postStatus: posts.status,
      postKind: posts.kind,
      postDeletedAt: posts.deletedAt,
    })
    .from(issues)
    .leftJoin(posts, eq(posts.id, issues.postId))
    .where(eq(issues.id, issueId))
    .limit(1);
  if (!row || (row.issue.status !== "queued" && row.issue.status !== "sending")) return "done";
  if (row.issue.attempt !== attempt) return "done";
  if (
    row.title === null ||
    row.emailSubject === null ||
    row.emailPreview === null ||
    row.slug === null ||
    row.content === null ||
    row.postKind !== "post" ||
    row.postStatus !== "published" ||
    row.postDeletedAt !== null
  ) {
    return "post_gone";
  }
  const [counted] = await db
    .select({ total: sql<number>`count(*)` })
    .from(subscribers)
    .where(eq(subscribers.status, "confirmed"));
  return {
    issueId,
    scheduledFor: row.issue.scheduledFor,
    title: row.title,
    emailSubject: row.emailSubject,
    emailPreview: row.emailPreview,
    slug: row.slug,
    content: row.content,
    readers: Number(counted?.total ?? 0),
    hasBroadcast: row.issue.broadcastCiphertext !== null,
    topicId: row.issue.topicId,
  };
}

/** `queued` becomes `sending`. A run that starts again finds it already there, which is fine. */
export async function markIssueSending(db: Db, issueId: string, attempt = 0): Promise<void> {
  await db
    .update(issues)
    .set({ status: "sending", updatedAt: new Date() })
    .where(and(eq(issues.id, issueId), eq(issues.status, "queued"), eq(issues.attempt, attempt)));
}

/** Keeps the Resend broadcast ID, encrypted. It is saved once: a second save changes nothing. */
export async function saveBroadcastId(
  db: Db,
  ring: KeyRing,
  issueId: string,
  broadcastId: string,
  fingerprintKey?: string,
): Promise<void> {
  const encrypted = await encryptSecret(ring, context(issueId), broadcastId);
  // The fingerprint lets a webhook call find this issue (D-086). Without a key there is none.
  const fingerprinted = fingerprintKey
    ? await broadcastFingerprint(fingerprintKey, broadcastId)
    : null;
  await db
    .update(issues)
    .set({
      broadcastKeyVersion: encrypted.keyVersion,
      broadcastIv: encrypted.iv,
      broadcastCiphertext: encrypted.ciphertext,
      broadcastFingerprint: fingerprinted,
      updatedAt: new Date(),
    })
    .where(and(eq(issues.id, issueId), isNull(issues.broadcastCiphertext)));
}

/** The Resend broadcast ID, or null if none was made yet. Server code only: never log or return it. */
export async function readBroadcastId(
  db: Db,
  ring: KeyRing,
  issueId: string,
): Promise<string | null> {
  const [row] = await db
    .select({
      keyVersion: issues.broadcastKeyVersion,
      iv: issues.broadcastIv,
      ciphertext: issues.broadcastCiphertext,
    })
    .from(issues)
    .where(eq(issues.id, issueId))
    .limit(1);
  if (!row || row.keyVersion === null || row.iv === null || row.ciphertext === null) return null;
  const value: EncryptedValue = {
    keyVersion: row.keyVersion,
    iv: row.iv,
    ciphertext: row.ciphertext,
  };
  return decryptSecret(ring, context(issueId), value);
}

/** The issue went out. It records when, and to how many confirmed readers. */
export async function finishIssue(db: Db, issueId: string, attempt = 0): Promise<void> {
  const now = new Date();
  const [counted] = await db
    .select({ total: sql<number>`count(*)` })
    .from(subscribers)
    .where(eq(subscribers.status, "confirmed"));
  const recipients = Number(counted?.total ?? 0);
  const changed = await db
    .update(issues)
    .set({ status: "sent", sentAt: now, recipientCount: recipients, failure: "", updatedAt: now })
    .where(
      and(
        eq(issues.id, issueId),
        eq(issues.attempt, attempt),
        inArray(issues.status, ["queued", "sending"]),
      ),
    )
    .returning({ id: issues.id });
  if (changed.length === 0) return;
  await activityInsert(db, SYSTEM, {
    action: "issue.sent",
    targetType: "issue",
    targetId: issueId,
    details: { recipients },
  });
}

/** The issue ended without going out. `message` is for the writer: plain words, no key, no address. */
export async function failIssue(
  db: Db,
  issueId: string,
  message: string,
  attempt = 0,
): Promise<void> {
  const failure = message.replace(/\s+/g, " ").trim().slice(0, MAX_FAILURE_LENGTH);
  const changed = await db
    .update(issues)
    .set({ status: "failed", failure, updatedAt: new Date() })
    .where(
      and(
        eq(issues.id, issueId),
        eq(issues.attempt, attempt),
        inArray(issues.status, ["queued", "sending"]),
      ),
    )
    .returning({ id: issues.id });
  if (changed.length === 0) return;
  await activityInsert(db, SYSTEM, {
    action: "issue.failed",
    targetType: "issue",
    targetId: issueId,
    details: { failure },
  });
}

/** Issues that have been `queued` too long: no run started for them. The clock starts one each. */
export async function listStaleIssues(db: Db, now: Date = new Date()): Promise<string[]> {
  const rows = await db
    .select({ id: issues.id })
    .from(issues)
    .where(
      and(
        eq(issues.status, "queued"),
        lt(issues.createdAt, new Date(now.getTime() - STALE_AFTER_MS)),
      ),
    )
    .limit(MAX_STALE);
  return rows.map((row) => row.id);
}

/** Which try an issue is on. A run for a later try has its own run ID (`startSendWorkflow`). */
export async function issueAttempt(db: Db, issueId: string): Promise<number> {
  const [row] = await db
    .select({ attempt: issues.attempt })
    .from(issues)
    .where(eq(issues.id, issueId))
    .limit(1);
  return row?.attempt ?? 0;
}

/** The issue that an approved request made, so the route can start its send. */
export async function issueForApproval(db: Db, approvalId: string): Promise<string | null> {
  const [row] = await db
    .select({ id: issues.id })
    .from(issues)
    .where(eq(issues.approvalId, approvalId))
    .limit(1);
  return row?.id ?? null;
}
