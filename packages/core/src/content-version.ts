import { type Db, eq, settings, sql } from "@altpress/db";

// Not a setting a person can set: `setSetting` only takes names with letters, numbers and dots,
// so this name (it has an underscore) can never come from the dashboard or the API.
const KEY = "content_version";

/**
 * A number that goes up by one whenever something a reader sees changes: a post goes live, is
 * taken down, edited or deleted, or the site's name or design changes. The reader site adds it to
 * the address of every cached page, so after a change the old copies stop matching.
 */
export async function readContentVersion(db: Db): Promise<number> {
  const [row] = await db
    .select({ value: settings.value })
    .from(settings)
    .where(eq(settings.key, KEY));
  const value = row ? Number(row.value) : 0;
  return Number.isSafeInteger(value) && value >= 0 ? value : 0;
}

/** The statement that raises the version, to put in a `db.batch` together with the change itself. */
export function contentVersionBump(db: Db) {
  return db
    .insert(settings)
    .values({ key: KEY, value: "1" })
    .onConflictDoUpdate({
      target: settings.key,
      set: { value: sql`cast(${settings.value} as integer) + 1`, updatedAt: new Date() },
    });
}

/**
 * Raises the version after a change that was already saved. If this fails the change still
 * stands, and the cached pages are out of date for at most the cache lifetime (5 minutes), so the
 * error is logged and not thrown. It never says what changed.
 */
export async function bumpContentVersion(db: Db): Promise<void> {
  try {
    await contentVersionBump(db);
  } catch {
    console.error("The content version did not go up. Cached pages stay old until they expire.");
  }
}
