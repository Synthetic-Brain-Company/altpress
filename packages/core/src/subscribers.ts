import {
  and,
  asc,
  consents,
  type Db,
  desc,
  eq,
  inArray,
  isNull,
  SUBSCRIBER_STATUSES,
  type SubscriberStatus,
  sql,
  subscribers,
} from "@altpress/db";
import { generateId } from "@altpress/ids";
import { activityInsert } from "./activity";
import { consentStatements, loadReadingInsights } from "./consent";
import { decodeCursor, encodeCursor } from "./cursor";
import { CoreError } from "./errors";
import { type Actor, assertAllowed } from "./permissions";

/** How long the link in a confirm email works. */
export const CONFIRM_HOURS = 48;
/** A person can ask for a new confirm email at most this often. It stops the form being used to fill an inbox. */
export const RESEND_MINUTES = 10;

const MAX_EMAIL_LENGTH = 254;
const EMAIL_FORMAT = /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/;
// biome-ignore lint/suspicious/noControlCharactersInRegex: this is the check for them.
const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f]/;

export async function hashToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function newToken(): string {
  // 24 random bytes make exactly 32 base64url characters.
  return btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(24))))
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
}

/** An email address as we keep it (trimmed, lower case), or null when it does not look right. */
export function normalizeEmail(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const email = value.trim().toLowerCase();
  if (
    email.length > MAX_EMAIL_LENGTH ||
    CONTROL_CHARACTERS.test(email) ||
    !EMAIL_FORMAT.test(email)
  ) {
    return null;
  }
  return email;
}

/** What the caller must do after a sign-up: send this link, or nothing. The reader sees the same answer either way. */
export interface SubscriptionRequest {
  send: { id: string; email: string; token: string } | null;
}

/**
 * A reader asks for the newsletter. Nothing is sent from here: the caller sends the confirm email
 * with the token. The token itself is never stored, only its hash.
 *
 * The answer must not tell the reader whether the address is already on the list, so a person who is
 * confirmed, or who left (unsubscribed, bounced or complained), gets `send: null` and the same page.
 * Someone who left is never added back (CLAUDE.md > Hard rules 4).
 */
export async function requestSubscription(
  db: Db,
  input: { email: unknown },
  now: Date = new Date(),
): Promise<SubscriptionRequest> {
  if (typeof input.email !== "string") {
    throw new CoreError("invalid_input", "The email address must be text.", "email");
  }
  const email = normalizeEmail(input.email);
  if (!email) {
    throw new CoreError(
      "invalid_input",
      "This email address does not look right. Check it and try again.",
      "email",
    );
  }

  const [existing] = await db.select().from(subscribers).where(eq(subscribers.email, email));
  const token = newToken();
  const tokenHash = await hashToken(token);
  const tokenExpiresAt = new Date(now.getTime() + CONFIRM_HOURS * 60 * 60 * 1000);

  if (!existing) {
    const id = generateId("sub");
    await db.batch([
      db.insert(subscribers).values({
        id,
        email,
        status: "pending",
        tokenHash,
        tokenExpiresAt,
        requestedAt: now,
      }),
      activityInsert(
        db,
        { type: "system" },
        { action: "subscriber.requested", targetType: "subscriber", targetId: id },
      ),
    ]);
    return { send: { id, email, token } };
  }

  if (existing.status !== "pending") return { send: null };
  if (now.getTime() - existing.requestedAt.getTime() < RESEND_MINUTES * 60 * 1000) {
    return { send: null };
  }
  await db
    .update(subscribers)
    .set({ tokenHash, tokenExpiresAt, requestedAt: now })
    .where(and(eq(subscribers.id, existing.id), eq(subscribers.status, "pending")));
  return { send: { id: existing.id, email, token } };
}

export type ConfirmResult = "confirmed" | "expired" | "unknown";

/**
 * The reader clicks the link in the confirm email. The link works once: the token is cleared, so a
 * second click is `unknown`. An old link is `expired`, and the reader signs up again.
 */
export async function confirmSubscription(
  db: Db,
  token: string,
  now: Date = new Date(),
  options: { readingInsights?: boolean } = {},
): Promise<ConfirmResult> {
  const tokenHash = await hashToken(token);
  const [row] = await db
    .select()
    .from(subscribers)
    .where(and(eq(subscribers.tokenHash, tokenHash), eq(subscribers.status, "pending")));
  if (!row) return "unknown";
  if (!row.tokenExpiresAt || row.tokenExpiresAt.getTime() < now.getTime()) return "expired";
  await db.batch([
    db
      .update(subscribers)
      .set({ status: "confirmed", confirmedAt: now, tokenHash: null, tokenExpiresAt: null })
      .where(and(eq(subscribers.id, row.id), eq(subscribers.status, "pending"))),
    activityInsert(
      db,
      { type: "system" },
      { action: "subscriber.confirmed", targetType: "subscriber", targetId: row.id },
    ),
    // A "yes" to reading insights is saved with the confirm, in the same batch, and only then.
    ...(options.readingInsights === true
      ? consentStatements(db, row.id, true, "confirm_page")
      : []),
  ]);
  return "confirmed";
}

/** The confirm email could not be sent. Lets the same person ask again at once, not after the wait. */
export async function releaseSubscriptionRequest(db: Db, email: string): Promise<void> {
  await db
    .update(subscribers)
    .set({ requestedAt: new Date(0) })
    .where(
      and(eq(subscribers.email, email.trim().toLowerCase()), eq(subscribers.status, "pending")),
    );
}

/**
 * Confirmed readers who have no Resend contact yet, oldest first. Only `confirmed` counts, so
 * nobody who left is ever sent to Resend (CLAUDE.md > Hard rules 4).
 */
export async function listUnsyncedSubscribers(
  db: Db,
  limit: number,
): Promise<{ id: string; email: string }[]> {
  return db
    .select({ id: subscribers.id, email: subscribers.email })
    .from(subscribers)
    .where(and(eq(subscribers.status, "confirmed"), isNull(subscribers.resendSyncedAt)))
    .orderBy(asc(subscribers.confirmedAt))
    .limit(limit);
}

/** Resend has the contact now. The activity entry holds the ID, never the address. */
export async function markSubscriberSynced(
  db: Db,
  id: string,
  now: Date = new Date(),
): Promise<void> {
  await db.batch([
    db
      .update(subscribers)
      .set({ resendSyncedAt: now })
      .where(and(eq(subscribers.id, id), isNull(subscribers.resendSyncedAt))),
    activityInsert(
      db,
      { type: "system" },
      { action: "subscriber.synced", targetType: "subscriber", targetId: id },
    ),
  ]);
}

export type LeaveReason = "unsubscribed" | "bounced" | "complained";

/**
 * Resend told us a reader left: they unsubscribed, their address bounced for good, or they marked
 * a mail as spam. They are never mailed again, and nothing adds them back (CLAUDE.md > Hard rules
 * 4). A reader who already left keeps the first reason. Returns false for an address we do not
 * know. The activity entry holds the subscriber ID, never the address.
 */
export async function markSubscriberLeft(
  db: Db,
  email: string,
  reason: LeaveReason,
  now: Date = new Date(),
): Promise<boolean> {
  const stillOn = ["pending", "confirmed"] as const;
  const [row] = await db
    .select({ id: subscribers.id })
    .from(subscribers)
    .where(
      and(eq(subscribers.email, email.trim().toLowerCase()), inArray(subscribers.status, stillOn)),
    );
  if (!row) return false;
  await db.batch([
    db
      .update(subscribers)
      .set({ status: reason, tokenHash: null, tokenExpiresAt: null, updatedAt: now })
      .where(and(eq(subscribers.id, row.id), inArray(subscribers.status, stillOn))),
    activityInsert(
      db,
      { type: "system" },
      { action: `subscriber.${reason}`, targetType: "subscriber", targetId: row.id },
    ),
  ]);
  return true;
}

const DEFAULT_PAGE_SIZE = 50;
const MAX_PAGE_SIZE = 100;

/** One reader as the list shows it. There is no IP address and no token. */
export interface SubscriberItem {
  id: string;
  email: string;
  status: SubscriberStatus;
  source: string;
  /** When they asked to join. */
  joinedAt: Date;
  /** When they clicked the confirm link. Empty until then. */
  confirmedAt: Date | null;
  /** Did they say yes to reading insights, and not take it back (D-092)? */
  readingInsights: boolean;
}

/**
 * The readers with one status, newest first, a page at a time. Owner or Editor, or a key with
 * `subscribers:read` (the route lets a key in; this check has the last word).
 */
export async function listSubscribers(
  db: Db,
  actor: Actor,
  options: { status?: SubscriberStatus; cursor?: string; limit?: number } = {},
): Promise<{ items: SubscriberItem[]; nextCursor: string | null }> {
  assertAllowed(actor, "subscribers.read");
  const status = options.status ?? "confirmed";
  if (!SUBSCRIBER_STATUSES.includes(status)) {
    throw new CoreError("invalid_input", "This status is not one we know.", "status");
  }
  const limit = Math.min(
    Math.max(Math.trunc(options.limit ?? DEFAULT_PAGE_SIZE), 1),
    MAX_PAGE_SIZE,
  );
  const after = options.cursor ? decodeCursor(options.cursor) : null;
  const rows = await db
    .select()
    .from(subscribers)
    .where(
      and(
        eq(subscribers.status, status),
        after
          ? sql`(${subscribers.createdAt} < ${after.at} or (${subscribers.createdAt} = ${after.at} and ${subscribers.id} < ${after.id}))`
          : undefined,
      ),
    )
    .orderBy(desc(subscribers.createdAt), desc(subscribers.id))
    .limit(limit + 1);
  const page = rows.slice(0, limit);
  const last = page[page.length - 1];
  const insights = await loadReadingInsights(
    db,
    page.map((row) => row.id),
  );
  return {
    items: page.map((row) => ({
      id: row.id,
      email: row.email,
      status: row.status,
      source: row.source,
      joinedAt: row.requestedAt,
      confirmedAt: row.confirmedAt,
      readingInsights: insights.has(row.id),
    })),
    nextCursor: rows.length > limit && last ? encodeCursor(last.createdAt, last.id) : null,
  };
}

/** One event in a reader's story. `at` is when it happened. */
export type TimelineKind =
  "asked" | "reminded" | "confirmed" | "insights_agreed" | "insights_withdrawn";

export interface ReaderProfile extends SubscriberItem {
  /** What we know happened, newest first. Only facts we keep: no opens or clicks yet. */
  timeline: { kind: TimelineKind; at: Date }[];
}

/**
 * One reader with the story we can tell from what we keep: when they asked to join, the one
 * reminder for imported people, when they confirmed, and each answer to the reading insights
 * question. Same permission as the list. There is no token, IP or Resend ID.
 */
export async function getSubscriber(db: Db, actor: Actor, id: string): Promise<ReaderProfile> {
  assertAllowed(actor, "subscribers.read");
  const [row] = await db.select().from(subscribers).where(eq(subscribers.id, id));
  if (!row) throw new CoreError("not_found", "No reader has this ID.");
  const answers = await db
    .select({ given: consents.given, at: consents.createdAt })
    .from(consents)
    .where(eq(consents.subscriberId, id))
    .orderBy(asc(consents.createdAt), sql`rowid`);
  const timeline: ReaderProfile["timeline"] = [{ kind: "asked", at: row.requestedAt }];
  if (row.remindedAt) timeline.push({ kind: "reminded", at: row.remindedAt });
  if (row.confirmedAt) timeline.push({ kind: "confirmed", at: row.confirmedAt });
  for (const answer of answers) {
    timeline.push({ kind: answer.given ? "insights_agreed" : "insights_withdrawn", at: answer.at });
  }
  // Newest first. A stable sort keeps the order of events with the same time.
  timeline.sort((a, b) => b.at.getTime() - a.at.getTime());
  const now = answers.length > 0 && answers[answers.length - 1]?.given === true;
  return {
    id: row.id,
    email: row.email,
    status: row.status,
    source: row.source,
    joinedAt: row.requestedAt,
    confirmedAt: row.confirmedAt,
    readingInsights: now,
    timeline,
  };
}

/** How many readers have each status, for the tabs. Same permission as the list. */
export async function countSubscribers(
  db: Db,
  actor: Actor,
): Promise<{ total: number; byStatus: Record<SubscriberStatus, number> }> {
  assertAllowed(actor, "subscribers.read");
  return countByStatus(db);
}

/**
 * The same counts, for the one door that may only count: a key with `subscribers:count` (D-110).
 * It sees numbers, never an address.
 */
export async function countSubscriberStatuses(
  db: Db,
  actor: Actor,
): Promise<{ total: number; byStatus: Record<SubscriberStatus, number> }> {
  assertAllowed(actor, "subscribers.count");
  return countByStatus(db);
}

async function countByStatus(
  db: Db,
): Promise<{ total: number; byStatus: Record<SubscriberStatus, number> }> {
  const rows = await db
    .select({ status: subscribers.status, count: sql<number>`count(*)` })
    .from(subscribers)
    .groupBy(subscribers.status);
  const byStatus = Object.fromEntries(SUBSCRIBER_STATUSES.map((name) => [name, 0])) as Record<
    SubscriberStatus,
    number
  >;
  for (const row of rows) byStatus[row.status] = Number(row.count);
  return { total: Object.values(byStatus).reduce((sum, n) => sum + n, 0), byStatus };
}
