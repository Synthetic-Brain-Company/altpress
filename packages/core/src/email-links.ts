import { asc, type Db, emailLinks, eq, inArray, sql } from "@altpress/db";

/** How many clicks an issue got. `filtered` clicks look like a machine, so they are not counted as readers (D-091). */
export interface ClickCounts {
  counted: number;
  filtered: number;
}

export const NO_CLICKS: ClickCounts = { counted: 0, filtered: 0 };

// D1 allows 100 bound values in a query. Drizzle binds all 5 columns of a row, so 15 rows is 75.
const LINK_CHUNK = 15;
const IN_CHUNK = 50;

/**
 * Saves the web addresses of an email by position. Safe to run twice: a second run for the same
 * issue only refreshes the address and keeps the counts. Nothing here reads a reader.
 */
export async function saveEmailLinks(db: Db, issueId: string, urls: string[]): Promise<void> {
  for (let start = 0; start < urls.length; start += LINK_CHUNK) {
    const rows = urls
      .slice(start, start + LINK_CHUNK)
      .map((url, offset) => ({ issueId, position: start + offset + 1, url }));
    await db
      .insert(emailLinks)
      .values(rows)
      .onConflictDoUpdate({
        target: [emailLinks.issueId, emailLinks.position],
        set: { url: sql`excluded.url` },
      });
  }
}

/**
 * Counts one click and returns where the reader goes next, or null when there is no such link.
 * A `filtered` click is counted apart and the reader still goes on. One statement, so two clicks
 * at once both count.
 */
export async function recordClick(
  db: Db,
  issueId: string,
  position: number,
  filtered: boolean,
): Promise<string | null> {
  const [row] = await db
    .update(emailLinks)
    .set(
      filtered
        ? { filteredClicks: sql`${emailLinks.filteredClicks} + 1` }
        : { clicks: sql`${emailLinks.clicks} + 1` },
    )
    .where(sql`${emailLinks.issueId} = ${issueId} and ${emailLinks.position} = ${position}`)
    .returning({ url: emailLinks.url });
  return row?.url ?? null;
}

/** One link of a sent email with its clicks (D-167). `position` is the order it has in the email. */
export interface LinkReportRow {
  position: number;
  url: string;
  clicks: number;
  filteredClicks: number;
}

/** The links of one issue in the order they appear in the email. */
export async function loadLinkReport(db: Db, issueId: string): Promise<LinkReportRow[]> {
  return db
    .select({
      position: emailLinks.position,
      url: emailLinks.url,
      clicks: emailLinks.clicks,
      filteredClicks: emailLinks.filteredClicks,
    })
    .from(emailLinks)
    .where(eq(emailLinks.issueId, issueId))
    .orderBy(asc(emailLinks.position));
}

/** The click numbers of these issues, in as few queries as D1 allows. */
export async function loadClickCounts(
  db: Db,
  issueIds: string[],
): Promise<Map<string, ClickCounts>> {
  const counts = new Map<string, ClickCounts>();
  for (let start = 0; start < issueIds.length; start += IN_CHUNK) {
    const rows = await db
      .select({
        issueId: emailLinks.issueId,
        counted: sql<number>`sum(${emailLinks.clicks})`,
        filtered: sql<number>`sum(${emailLinks.filteredClicks})`,
      })
      .from(emailLinks)
      .where(inArray(emailLinks.issueId, issueIds.slice(start, start + IN_CHUNK)))
      .groupBy(emailLinks.issueId);
    for (const row of rows) {
      counts.set(row.issueId, { counted: Number(row.counted), filtered: Number(row.filtered) });
    }
  }
  return counts;
}
