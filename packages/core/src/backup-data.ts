import { activityEntries, and, type Db, desc, eq, gt, sql } from "@altpress/db";
import { activityInsert } from "./activity";
import { type Actor, assertAllowed } from "./permissions";

/**
 * Tables that are left out of a backup. A session token or a magic link is a key to the site.
 * Both expire by themselves, and a restored site only needs everyone to sign in again.
 */
export const BACKUP_EXCLUDED_TABLES: readonly string[] = ["session", "verification"];

/**
 * Columns that are left out, for the same reason: a sign-in provider's tokens and a password hash,
 * and the hash of a confirm link that is waiting in somebody's inbox. A restored site loses nothing
 * a person cannot do again (sign in, or ask for a new confirm link).
 */
export const BACKUP_EXCLUDED_COLUMNS: Readonly<Record<string, readonly string[]>> = {
  account: ["access_token", "refresh_token", "id_token", "password"],
  subscribers: ["token_hash"],
};

const BACKUP_ROWS_PER_PAGE = 500;
const NAME = /^[A-Za-z0-9_]+$/;

/** A table or column name from sqlite_master, in quotes. Only plain names get through. */
function quoted(name: string): string {
  if (!NAME.test(name)) throw new Error("A table or column name is not plain.");
  return `"${name}"`;
}

interface MasterRow {
  type: string;
  name: string;
  tbl_name: string;
  sql: string | null;
}

async function master(db: Db): Promise<MasterRow[]> {
  return (await db.all(
    sql`select type, name, tbl_name, sql from sqlite_master where type in ('table', 'index') and sql is not null order by type desc, name`,
  )) as MasterRow[];
}

/**
 * The tables a backup holds, sorted by name. Not the tables SQLite and Cloudflare keep for
 * themselves, not the search index (it is rebuilt from the posts), and not the tables above.
 */
export async function listBackupTables(db: Db): Promise<string[]> {
  const rows = await master(db);
  const virtual = rows
    .filter((row) => row.type === "table" && /^create virtual table/i.test(row.sql ?? ""))
    .map((row) => row.name);
  return rows
    .filter((row) => row.type === "table")
    .map((row) => row.name)
    .filter(
      (name) =>
        NAME.test(name) &&
        !name.startsWith("sqlite_") &&
        !name.startsWith("_cf_") &&
        !name.startsWith("d1_") &&
        !name.startsWith("__drizzle") &&
        !BACKUP_EXCLUDED_TABLES.includes(name) &&
        // A virtual table and its shadow tables (`post_search`, `post_search_data`, ...).
        !virtual.some((base) => name === base || name.startsWith(`${base}_`)),
    )
    .sort();
}

/**
 * The statements that make the tables and their indexes again, as written in the database.
 * Excluded columns stay in the statement (the column exists, the backup holds no value for it).
 */
export async function backupSchema(db: Db, tables: readonly string[]): Promise<string> {
  const wanted = new Set(tables);
  const rows = (await master(db)).filter((row) => wanted.has(row.tbl_name));
  return `${rows.map((row) => `${row.sql};`).join("\n\n")}\n`;
}

/** The columns of a table that a backup holds, in table order. */
export async function backupColumns(db: Db, table: string): Promise<string[]> {
  const rows = (await db.all(sql.raw(`pragma table_info(${quoted(table)})`))) as { name: string }[];
  const left = BACKUP_EXCLUDED_COLUMNS[table] ?? [];
  return rows.map((row) => row.name).filter((name) => !left.includes(name));
}

type Cell = string | number | null;

/**
 * The rows of one table, as plain objects, 500 at a time (by row number, so a big table is read in
 * one pass). A row is read once: a row added during the backup may or may not be in it.
 */
export async function* backupRows(
  db: Db,
  table: string,
  columns: readonly string[],
): AsyncGenerator<Record<string, Cell>> {
  const list = columns.map(quoted).join(", ");
  let after = 0;
  for (;;) {
    const rows = (await db.all(
      sql.raw(
        `select rowid as "__rowid", ${list} from ${quoted(table)} where rowid > ${after} order by rowid limit ${BACKUP_ROWS_PER_PAGE}`,
      ),
    )) as Record<string, Cell>[];
    for (const row of rows) {
      const { __rowid, ...rest } = row;
      after = Number(__rowid);
      yield rest;
    }
    if (rows.length < BACKUP_ROWS_PER_PAGE) return;
  }
}

export interface BackupSummary {
  /** The backup's file name in storage, such as `backups/2026-12-23.zip`. */
  key: string;
  tables: number;
  rows: number;
  bytes: number;
}

/**
 * Written by the clock, as the system, at the clock's own time (`at`), so the hour of the wait
 * after a failure is counted on the same clock. Counts only: no row, address or name goes in the log.
 */
export async function recordBackup(db: Db, summary: BackupSummary, at: Date): Promise<void> {
  await db.insert(activityEntries).values({
    at,
    actorType: "system",
    actorId: null,
    action: "backup.created",
    targetType: "backup",
    targetId: summary.key,
    details: JSON.stringify({
      tables: summary.tables,
      rows: summary.rows,
      bytes: summary.bytes,
    }),
  });
}

/** A failed try. `reason` is a short fixed word, never an error message. */
export async function recordBackupFailure(
  db: Db,
  key: string,
  reason: string,
  at: Date,
): Promise<void> {
  await db.insert(activityEntries).values({
    at,
    actorType: "system",
    actorId: null,
    action: "backup.failed",
    targetType: "backup",
    targetId: key,
    details: JSON.stringify({ reason }),
  });
}

/** Whether a try failed after `since`. The clock waits an hour after a failure. */
export async function backupFailedSince(db: Db, since: Date): Promise<boolean> {
  const [row] = await db
    .select({ id: activityEntries.id })
    .from(activityEntries)
    .where(and(eq(activityEntries.action, "backup.failed"), gt(activityEntries.at, since)))
    .orderBy(desc(activityEntries.at))
    .limit(1);
  return Boolean(row);
}

/** Who may list and download backups: the owner. A backup holds every subscriber's address. */
export function assertCanReadBackups(actor: Actor): void {
  assertAllowed(actor, "backups.read");
}

/** Writes that a person downloaded a backup. The date only. */
export async function recordBackupDownload(db: Db, actor: Actor, key: string): Promise<void> {
  assertCanReadBackups(actor);
  await activityInsert(db, actor, {
    action: "backup.downloaded",
    targetType: "backup",
    targetId: key,
  });
}
