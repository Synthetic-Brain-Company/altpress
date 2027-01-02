import {
  healSearch,
  publishDue,
  purgeResearchTrash,
  purgeSiteViews,
  purgeTrash,
} from "@altpress/core";
import type { Db } from "@altpress/db";
import { runBackup } from "./backup";

/**
 * The work of the 5-minute clock: publish scheduled posts that are due, remove posts and research packs that
 * were 30 days in the trash, remove site visits older than 90 days (D-171), then repair the site search index. With a `bucket`, the last step is the
 * night's backup to R2 (D-096): from 21:00 UTC, once a night. All are safe to run twice.
 */
export async function runClock(db: Db, now: Date = new Date(), bucket?: R2Bucket): Promise<void> {
  await publishDue(db, now);
  await purgeTrash(db, now);
  await purgeResearchTrash(db, now);
  await purgeSiteViews(db, now);
  await healSearch(db);
  if (bucket) await runBackup(db, bucket, now);
}
