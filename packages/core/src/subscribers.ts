import { and, asc, type Db, eq, inArray, isNull, subscribers } from "@altpress/db";
import { generateId } from "@altpress/ids";
import { activityInsert } from "./activity";
import { CoreError } from "./errors";

/** How long the link in a confirm email works. */
export const CONFIRM_HOURS = 48;
/** A person can ask for a new confirm email at most this often. It stops the form being used to fill an inbox. */
export const RESEND_MINUTES = 10;

const MAX_EMAIL_LENGTH = 254;
const EMAIL_FORMAT = /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/;
// biome-ignore lint/suspicious/noControlCharactersInRegex: this is the check for them.
const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f]/;

async function hashToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function newToken(): string {
  // 24 random bytes make exactly 32 base64url characters.
  return btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(24))))
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
}

/** What the caller must do after a sign-up: send this link, or nothing. The reader sees the same answer either way. */
export interface SubscriptionRequest {
  send: { email: string; token: string } | null;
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
  const email = input.email.trim().toLowerCase();
  if (
    email.length > MAX_EMAIL_LENGTH ||
    CONTROL_CHARACTERS.test(email) ||
    !EMAIL_FORMAT.test(email)
  ) {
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
    return { send: { email, token } };
  }

  if (existing.status !== "pending") return { send: null };
  if (now.getTime() - existing.requestedAt.getTime() < RESEND_MINUTES * 60 * 1000) {
    return { send: null };
  }
  await db
    .update(subscribers)
    .set({ tokenHash, tokenExpiresAt, requestedAt: now })
    .where(and(eq(subscribers.id, existing.id), eq(subscribers.status, "pending")));
  return { send: { email, token } };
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
