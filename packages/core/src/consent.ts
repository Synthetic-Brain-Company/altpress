import { asc, consents, type Db, inArray, sql } from "@altpress/db";
import { generateId } from "@altpress/ids";
import { activityInsert } from "./activity";

/** The level the reader is asked about: reading insights, as in docs/ANALYTICS.md (level 2). */
export const READING_INSIGHTS_LEVEL = 2;

/**
 * The words a reader agrees to. The version is saved with every answer. The sentence of a version
 * must never change: a new sentence gets a new version, so the writer can show what each reader
 * saw. It promises nothing the product does not do yet (D-092).
 */
export const READING_INSIGHTS_WORDING = {
  version: "reading-insights-1",
  text: (siteName: string) =>
    `Let ${siteName} see which emails I open and what I read, so it can send me better writing. If I do not tick this box, I still get every email.`,
} as const;

const CHUNK = 50;

/** The statements that save a "yes" and log it. For `db.batch`. The log has no address. */
export function consentGivenStatements(db: Db, subscriberId: string, source: "confirm_page") {
  return [
    db.insert(consents).values({
      id: generateId("cns"),
      subscriberId,
      level: READING_INSIGHTS_LEVEL,
      given: true,
      wording: READING_INSIGHTS_WORDING.version,
      source,
    }),
    activityInsert(
      db,
      { type: "system" },
      {
        action: "subscriber.consent_given",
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
