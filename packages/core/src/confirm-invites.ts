import { and, type Db, eq, inArray, isNull, lt, or, sql, subscribers } from "@altpress/db";
import { activityInsert } from "./activity";
import { type Actor, assertAllowed } from "./permissions";
import { CONFIRM_HOURS, hashToken, newToken } from "./subscribers";

/**
 * The confirm email for people who were imported (D-103). An import adds people as "waiting to
 * confirm" and sends nothing (D-101, D-102). Here the owner asks for the confirm email, after
 * seeing how many people it goes to. Only the owner may (`subscribers.invite`): no editor, no key.
 *
 * Who is "waiting": pending, from an import, with no live link. A person who has a link that still
 * works was already asked, and is left alone until it ends. A person who confirmed or left is never
 * asked (CLAUDE.md > Hard rules 4). People who signed up on the form got their email then.
 */
export const INVITE_SOURCES = ["substack", "csv"];

/** One call asks this many people. Resend takes 10 requests a second, and a request must stay short. */
export const INVITES_PER_CALL = 10;

const waiting = (now: Date) =>
  and(
    eq(subscribers.status, "pending"),
    inArray(subscribers.source, INVITE_SOURCES),
    or(isNull(subscribers.tokenHash), lt(subscribers.tokenExpiresAt, now)),
  );

export async function countWaitingInvites(
  db: Db,
  actor: Actor,
  now: Date = new Date(),
): Promise<number> {
  assertAllowed(actor, "subscribers.invite");
  const [row] = await db
    .select({ total: sql<number>`count(*)` })
    .from(subscribers)
    .where(waiting(now));
  return row?.total ?? 0;
}

export interface Invite {
  id: string;
  email: string;
  token: string;
}

/**
 * Gives a new link to the next people who are waiting, and says who. The caller must send each
 * email and then call `releaseInvite` for each one that failed. The token is never stored, only its
 * hash. Two calls at once never give the same person two links: each person is taken in one step.
 */
export async function claimInvites(
  db: Db,
  actor: Actor,
  now: Date = new Date(),
  limit: number = INVITES_PER_CALL,
): Promise<Invite[]> {
  assertAllowed(actor, "subscribers.invite");
  const next = await db
    .select({ id: subscribers.id, email: subscribers.email })
    .from(subscribers)
    .where(waiting(now))
    .orderBy(subscribers.email)
    .limit(limit);
  const claimed: Invite[] = [];
  for (const person of next) {
    const token = newToken();
    const taken = await db
      .update(subscribers)
      .set({
        tokenHash: await hashToken(token),
        tokenExpiresAt: new Date(now.getTime() + CONFIRM_HOURS * 60 * 60 * 1000),
      })
      .where(and(eq(subscribers.id, person.id), waiting(now)))
      .returning({ id: subscribers.id });
    if (taken.length > 0) claimed.push({ ...person, token });
  }
  return claimed;
}

/** The email could not be sent. The person is waiting again, so the next call tries them once more. */
export async function releaseInvite(db: Db, id: string): Promise<void> {
  await db
    .update(subscribers)
    .set({ tokenHash: null, tokenExpiresAt: null })
    .where(and(eq(subscribers.id, id), eq(subscribers.status, "pending")));
}

/** One entry for each call. Counts only: never an address. */
export async function recordInvites(
  db: Db,
  actor: Actor,
  result: { sent: number; failed: number },
): Promise<void> {
  if (result.sent + result.failed === 0) return;
  await activityInsert(db, actor, {
    action: "subscribers.invited",
    targetType: "import",
    details: result,
  });
}

/**
 * A person who got the confirm email says no. Only a person who is still waiting can: someone who
 * confirmed may already be a Resend contact, and leaving that list is done with the unsubscribe
 * link in the newsletter (it reaches Resend). Returns "left" or "not_waiting". The activity entry
 * holds the subscriber ID, never the address.
 */
export async function stopWaiting(
  db: Db,
  id: string,
  now: Date = new Date(),
): Promise<"left" | "not_waiting"> {
  const [row] = await db
    .select({ status: subscribers.status })
    .from(subscribers)
    .where(eq(subscribers.id, id));
  if (!row) return "not_waiting";
  if (row.status === "unsubscribed") return "left";
  if (row.status !== "pending") return "not_waiting";
  await db.batch([
    db
      .update(subscribers)
      .set({ status: "unsubscribed", tokenHash: null, tokenExpiresAt: null, updatedAt: now })
      .where(and(eq(subscribers.id, id), eq(subscribers.status, "pending"))),
    activityInsert(
      db,
      { type: "system" },
      { action: "subscriber.unsubscribed", targetType: "subscriber", targetId: id },
    ),
  ]);
  return "left";
}
