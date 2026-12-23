import {
  activityEntries,
  and,
  asc,
  consents,
  type Db,
  eq,
  gt,
  inArray,
  sql,
  subscribers,
} from "@altpress/db";
import { generateId } from "@altpress/ids";
import { activityInsert } from "./activity";

/** The level the reader is asked about: reading insights, as in docs/ANALYTICS.md (level 2). */
export const READING_INSIGHTS_LEVEL = 2;

/**
 * The words a reader agrees to, by version. The version is saved with every answer. The sentence
 * of a version must never change: a new sentence gets a new version, so the writer can show what
 * each reader saw (D-092, D-093). Version 2 adds the promise that the reader can change their mind,
 * which is true since the preferences page exists.
 */
export const READING_INSIGHTS_WORDINGS = {
  "reading-insights-1": (siteName: string) =>
    `Let ${siteName} see which emails I open and what I read, so it can send me better writing. If I do not tick this box, I still get every email.`,
  "reading-insights-2": (siteName: string) =>
    `Let ${siteName} see which emails I open and what I read, so it can send me better writing. If I do not tick this box, I still get every email. I can change my mind at any time.`,
} as const;

/** The words a reader sees now. */
export const READING_INSIGHTS_WORDING = {
  version: "reading-insights-2",
  text: READING_INSIGHTS_WORDINGS["reading-insights-2"],
} as const;

const CHUNK = 50;

/** The statements that save an answer and log it. For `db.batch`. The log has no address. */
export function consentStatements(
  db: Db,
  subscriberId: string,
  given: boolean,
  source: "confirm_page" | "preferences_page",
) {
  return [
    db.insert(consents).values({
      id: generateId("cns"),
      subscriberId,
      level: READING_INSIGHTS_LEVEL,
      given,
      wording: READING_INSIGHTS_WORDING.version,
      source,
    }),
    activityInsert(
      db,
      { type: "system" },
      {
        action: given ? "subscriber.consent_given" : "subscriber.consent_withdrawn",
        targetType: "subscriber",
        targetId: subscriberId,
        details: { level: READING_INSIGHTS_LEVEL, wording: READING_INSIGHTS_WORDING.version },
      },
    ),
  ] as const;
}

/**
 * Which of these readers have said yes to reading insights now. The newest answer of a reader
 * counts, so a later "no" cancels an earlier "yes".
 */
export async function loadReadingInsights(db: Db, subscriberIds: string[]): Promise<Set<string>> {
  const yes = new Set<string>();
  for (let start = 0; start < subscriberIds.length; start += CHUNK) {
    const rows = await db
      .select({ subscriberId: consents.subscriberId, given: consents.given })
      .from(consents)
      .where(inArray(consents.subscriberId, subscriberIds.slice(start, start + CHUNK)))
      .orderBy(asc(consents.createdAt), sql`rowid`);
    // Oldest first, so the last row of each reader is the one that counts.
    for (const row of rows) {
      if (row.given) yes.add(row.subscriberId);
      else yes.delete(row.subscriberId);
    }
  }
  return yes;
}

/**
 * Saves the reader's answer from the preferences page. Only a confirmed reader can answer, and an
 * answer that is already the current one is not saved again, so the record shows real changes.
 */
export async function setReadingInsights(
  db: Db,
  subscriberId: string,
  given: boolean,
): Promise<"changed" | "same" | "not_found"> {
  const [row] = await db
    .select({ id: subscribers.id })
    .from(subscribers)
    .where(and(eq(subscribers.id, subscriberId), eq(subscribers.status, "confirmed")));
  if (!row) return "not_found";
  const current = (await loadReadingInsights(db, [subscriberId])).has(subscriberId);
  if (current === given) return "same";
  await db.batch([...consentStatements(db, subscriberId, given, "preferences_page")]);
  return "changed";
}

/** The ID of the confirmed reader with this address, or null. Nobody who left, or has not confirmed, is found. */
export async function findConfirmedSubscriberId(db: Db, email: string): Promise<string | null> {
  const [row] = await db
    .select({ id: subscribers.id })
    .from(subscribers)
    .where(
      and(eq(subscribers.email, email.trim().toLowerCase()), eq(subscribers.status, "confirmed")),
    );
  return row?.id ?? null;
}

/** A reader may be sent this many preferences links in an hour. It stops mail floods to one address. */
export const PREFERENCES_LINK_LIMIT = 3;
const PREFERENCES_LINK_WINDOW_MS = 60 * 60 * 1000;
const PREFERENCES_LINK_ACTION = "subscriber.preferences_link_sent";

/** Counted from the activity log, as for test emails. Two calls at once can both pass: this guards against a flood, not an exact count. */
export async function canSendPreferencesLink(
  db: Db,
  subscriberId: string,
  now: Date = new Date(),
): Promise<boolean> {
  const recent = await db
    .select({ id: activityEntries.id })
    .from(activityEntries)
    .where(
      and(
        eq(activityEntries.action, PREFERENCES_LINK_ACTION),
        eq(activityEntries.targetId, subscriberId),
        gt(activityEntries.at, new Date(now.getTime() - PREFERENCES_LINK_WINDOW_MS)),
      ),
    )
    .limit(PREFERENCES_LINK_LIMIT);
  return recent.length < PREFERENCES_LINK_LIMIT;
}

export async function recordPreferencesLink(db: Db, subscriberId: string): Promise<void> {
  await activityInsert(
    db,
    { type: "system" },
    { action: PREFERENCES_LINK_ACTION, targetType: "subscriber", targetId: subscriberId },
  );
}
