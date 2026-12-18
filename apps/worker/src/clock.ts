import { healSearch, publishDue, purgeTrash } from "@altpress/core";
import type { Db } from "@altpress/db";

/**
 * The work of the 5-minute clock: publish scheduled posts that are due, remove posts that were
 * 30 days in the trash, then repair the site search index. All are safe to run twice.
 */
export async function runClock(db: Db, now: Date = new Date()): Promise<void> {
  await publishDue(db, now);
  await purgeTrash(db, now);
  await healSearch(db);
}
