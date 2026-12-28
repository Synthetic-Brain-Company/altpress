import {
  activityEntries,
  and,
  type Db,
  desc,
  eq,
  gte,
  inArray,
  isNotNull,
  isNull,
  lt,
  sql,
  subscribers,
} from "@altpress/db";
import { activityInsert } from "./activity";
import { type Actor, assertAllowed } from "./permissions";
import { CONFIRM_HOURS, hashToken, newToken } from "./subscribers";

/**
 * The confirm email for people who were imported (D-103). An import adds people as "waiting to
 * confirm" and sends nothing (D-101, D-102). Here the owner asks for the confirm email, after
 * seeing how many people it goes to. Only the owner may (`subscribers.invite`): no editor, no key.
 *
 * Who is "waiting": pending, from an import, and never asked. A person who was asked is left alone
 * while the link works. When it ends without a click they can get one reminder (D-107). A person who confirmed or left is never
 * asked (CLAUDE.md > Hard rules 4). People who signed up on the form got their email then.
 */
export const INVITE_SOURCES = ["substack", "csv"];

/** One call asks this many people. Resend takes 10 requests a second, and a request must stay short. */
export const INVITES_PER_CALL = 10;

// Waiting for the first email: nobody has been asked yet (or the send failed and the link was given
// back). A person whose link ended without a click is not here: they are `remindable` (D-107).
const waiting = () =>
  and(
    eq(subscribers.status, "pending"),
    inArray(subscribers.source, INVITE_SOURCES),
    isNull(subscribers.tokenHash),
  );

/** Got the first email, did not click, the link has ended, and no reminder was sent yet. */
const remindable = (now: Date) =>
  and(
    eq(subscribers.status, "pending"),
    inArray(subscribers.source, INVITE_SOURCES),
    isNotNull(subscribers.tokenHash),
    lt(subscribers.tokenExpiresAt, now),
    isNull(subscribers.remindedAt),
  );

export async function countWaitingInvites(
  db: Db,
  actor: Actor,
  // Kept so a caller can still pass a time. "Never asked" does not depend on the time.
  _now: Date = new Date(),
): Promise<number> {
  assertAllowed(actor, "subscribers.invite");
  const [row] = await db
    .select({ total: sql<number>`count(*)` })
    .from(subscribers)
    .where(waiting());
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
    .where(waiting())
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
      .where(and(eq(subscribers.id, person.id), waiting()))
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

/** People who can get the one reminder: asked once, did not click, and the link has ended. */
export async function countRemindable(
  db: Db,
  actor: Actor,
  now: Date = new Date(),
): Promise<number> {
  assertAllowed(actor, "subscribers.invite");
  const [row] = await db
    .select({ total: sql<number>`count(*)` })
    .from(subscribers)
    .where(remindable(now));
  return row?.total ?? 0;
}

/**
 * Gives a new link to the next people who can get the reminder, and marks them as reminded in the
 * same step, so nobody gets two (also when two calls run at once). The caller sends each email and
 * calls `releaseReminder` for each one that failed.
 */
export async function claimReminders(
  db: Db,
  actor: Actor,
  now: Date = new Date(),
  limit: number = INVITES_PER_CALL,
): Promise<Invite[]> {
  assertAllowed(actor, "subscribers.invite");
  const next = await db
    .select({ id: subscribers.id, email: subscribers.email })
    .from(subscribers)
    .where(remindable(now))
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
        remindedAt: now,
      })
      .where(and(eq(subscribers.id, person.id), remindable(now)))
      .returning({ id: subscribers.id });
    if (taken.length > 0) claimed.push({ ...person, token });
  }
  return claimed;
}

/** The reminder could not be sent. The person can get it on the next try: the link is ended again. */
export async function releaseReminder(db: Db, id: string): Promise<void> {
  await db
    .update(subscribers)
    .set({ tokenExpiresAt: new Date(0), remindedAt: null })
    .where(and(eq(subscribers.id, id), eq(subscribers.status, "pending")));
}

/** One entry for each call. Counts only: never an address. */
export async function recordInvites(
  db: Db,
  actor: Actor,
  result: { sent: number; failed: number },
  kind: InviteKind = "invite",
): Promise<void> {
  if (result.sent + result.failed === 0) return;
  await activityInsert(db, actor, {
    action: kind === "reminder" ? "subscribers.reminded" : "subscribers.invited",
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

/** People who got the email and have a link that still works: asked, not yet answered. */
export async function countLiveInvites(
  db: Db,
  actor: Actor,
  now: Date = new Date(),
): Promise<number> {
  assertAllowed(actor, "subscribers.invite");
  const [row] = await db
    .select({ total: sql<number>`count(*)` })
    .from(subscribers)
    .where(
      and(
        eq(subscribers.status, "pending"),
        inArray(subscribers.source, INVITE_SOURCES),
        gte(subscribers.tokenExpiresAt, now),
      ),
    );
  return row?.total ?? 0;
}

/** A background run that has not written its end after this long is called stopped (D-105). */
export const INVITE_RUN_STALE_MS = 30 * 60 * 1000;

export interface InviteRunResult {
  sent: number;
  failed: number;
  problem: string | null;
}

/** The first email, or the one reminder. */
export type InviteKind = "invite" | "reminder";

export interface InviteRun {
  state: "idle" | "running";
  /** Which kind of run is going, or null when none is. */
  kind: InviteKind | null;
  startedAt: string | null;
  /** How the last run that ended went, or null if none has ended. */
  last: (InviteRunResult & { endedAt: string; kind: InviteKind }) | null;
}

/** The run starts and ends are activity entries, so no table is needed. Counts and a sentence only. */
export async function recordInviteRunStarted(
  db: Db,
  actor: Actor,
  kind: InviteKind = "invite",
): Promise<void> {
  assertAllowed(actor, "subscribers.invite");
  await activityInsert(db, actor, {
    action: "subscribers.invites_started",
    targetType: "import",
    details: { kind },
  });
}

export async function recordInviteRunEnded(
  db: Db,
  actor: Actor,
  result: InviteRunResult,
  kind: InviteKind = "invite",
): Promise<void> {
  assertAllowed(actor, "subscribers.invite");
  await activityInsert(db, actor, {
    action: "subscribers.invites_ended",
    targetType: "import",
    details: { ...result, kind },
  });
}

/** Is a run going, and how did the last one end? Read from the two entries above. */
export async function readInviteRun(
  db: Db,
  actor: Actor,
  now: Date = new Date(),
): Promise<InviteRun> {
  assertAllowed(actor, "subscribers.invite");
  const latest = (action: string) =>
    db
      .select({ at: activityEntries.at, details: activityEntries.details })
      .from(activityEntries)
      .where(eq(activityEntries.action, action))
      .orderBy(desc(activityEntries.at), desc(activityEntries.id))
      .limit(1);
  const [[started], [ended]] = await Promise.all([
    latest("subscribers.invites_started"),
    latest("subscribers.invites_ended"),
  ]);
  const last = ended ? { ...parseResult(ended.details), endedAt: ended.at.toISOString() } : null;
  if (!started) return { state: "idle", kind: null, startedAt: null, last };
  const over = ended !== undefined && ended.at.getTime() >= started.at.getTime();
  const stale = now.getTime() - started.at.getTime() > INVITE_RUN_STALE_MS;
  const running = !over && !stale;
  return {
    state: running ? "running" : "idle",
    kind: running ? parseKind(started.details) : null,
    startedAt: started.at.toISOString(),
    last,
  };
}

/** An entry from before reminders has no kind: it was the first email. */
function parseKind(details: string | null): InviteKind {
  try {
    const value = JSON.parse(details ?? "{}") as { kind?: unknown };
    return value.kind === "reminder" ? "reminder" : "invite";
  } catch {
    return "invite";
  }
}

function parseResult(details: string): InviteRunResult & { kind: InviteKind } {
  const value = JSON.parse(details) as Partial<InviteRunResult>;
  return {
    kind: parseKind(details),
    sent: typeof value.sent === "number" ? value.sent : 0,
    failed: typeof value.failed === "number" ? value.failed : 0,
    problem: typeof value.problem === "string" ? value.problem : null,
  };
}
