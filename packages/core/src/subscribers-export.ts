import { asc, type Db, sql, subscribers } from "@altpress/db";
import { activityInsert } from "./activity";
import { loadReadingInsights } from "./consent";
import { decodeCursor, encodeCursor } from "./cursor";
import { type Actor, assertAllowed } from "./permissions";

/** The columns of the subscriber file, in order. Open format: CSV, one reader on each line. */
export const SUBSCRIBER_CSV_HEADER = [
  "id",
  "email",
  "status",
  "source",
  "joined_at",
  "confirmed_at",
  "reading_insights",
] as const;

export const EXPORT_PAGE_SIZE = 500;

// A cell that starts with one of these can run as a formula when the file is opened in a
// spreadsheet. A single quote in front makes it plain text there.
const FORMULA_START = /^[=+\-@\t\r]/;

function cell(value: string): string {
  const safe = FORMULA_START.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** One CSV line, ending in a line break. */
export function csvLine(cells: readonly string[]): string {
  return `${cells.map(cell).join(",")}\r\n`;
}

export interface SubscriberCsvPage {
  /** The lines of this page, ready to write. */
  text: string;
  rows: number;
  /** Where the next page starts, or null at the end. */
  nextCursor: string | null;
}

/**
 * One page of the subscriber file, oldest first, every status. Owner only (D-094): a key and an
 * editor are refused. Pages are 500 readers, so a big list never sits in memory whole.
 */
export async function exportSubscribersPage(
  db: Db,
  actor: Actor,
  cursor: string | null,
): Promise<SubscriberCsvPage> {
  assertAllowed(actor, "subscribers.export");
  const after = cursor ? decodeCursor(cursor) : null;
  const rows = await db
    .select()
    .from(subscribers)
    .where(
      after
        ? sql`(${subscribers.createdAt} > ${after.at} or (${subscribers.createdAt} = ${after.at} and ${subscribers.id} > ${after.id}))`
        : undefined,
    )
    .orderBy(asc(subscribers.createdAt), asc(subscribers.id))
    .limit(EXPORT_PAGE_SIZE + 1);
  const page = rows.slice(0, EXPORT_PAGE_SIZE);
  const last = page[page.length - 1];
  const insights = await loadReadingInsights(
    db,
    page.map((row) => row.id),
  );
  const text = page
    .map((row) =>
      csvLine([
        row.id,
        row.email,
        row.status,
        row.source,
        row.requestedAt.toISOString(),
        row.confirmedAt ? row.confirmedAt.toISOString() : "",
        insights.has(row.id) ? "yes" : "no",
      ]),
    )
    .join("");
  return {
    text,
    rows: page.length,
    nextCursor:
      rows.length > EXPORT_PAGE_SIZE && last ? encodeCursor(last.createdAt, last.id) : null,
  };
}

/** Writes that a person downloaded the list. The count only: no address goes in the log. */
export async function recordSubscribersExport(db: Db, actor: Actor, total: number): Promise<void> {
  assertAllowed(actor, "subscribers.export");
  await activityInsert(db, actor, {
    action: "subscribers.exported",
    targetType: "subscribers",
    details: { rows: total },
  });
}
