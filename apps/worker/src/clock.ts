import { publishDue, purgeTrash } from "@altpress/core";
import type { Db } from "@altpress/db";

/**
 * The work of the 5-minute clock: publish scheduled posts that are due, then remove posts that
 * were 30 days in the trash. Both are safe to run twice.
 */
export async function runClock(db: Db, now: Date = new Date()): Promise<void> {
  await publishDue(db, now);
  await purgeTrash(db, now);
}
