import {
  BACKUP_EXCLUDED_COLUMNS,
  BACKUP_EXCLUDED_TABLES,
  backupColumns,
  backupFailedSince,
  backupRows,
  backupSchema,
  listBackupTables,
  recordBackup,
  recordBackupFailure,
} from "@altpress/core";
import type { Db } from "@altpress/db";
import { type ZipFile, zipStream } from "@altpress/exporter";

/** The clock starts the night's backup at this hour (UTC) or later. About 2:30 in the morning in India. */
export const BACKUP_HOUR_UTC = 21;
/** How many nightly backups are kept. Older ones are removed. */
export const BACKUP_KEEP = 14;
/** After a failed try the clock waits this long before the next one. */
export const BACKUP_RETRY_MS = 60 * 60 * 1000;
/** R2 wants parts of at least 5 MiB, all the same size except the last. */
const PART_BYTES = 8 * 1024 * 1024;
/** Rows are written in chunks of about this many bytes, not one row at a time. */
const CHUNK_BYTES = 64 * 1024;

const KEY_PATTERN = /^backups\/(\d{4}-\d{2}-\d{2})\.zip$/;
export const backupKey = (date: Date) => `backups/${date.toISOString().slice(0, 10)}.zip`;

/** The backup for a date like `2026-12-23`, or null when the text is not a date. */
export function keyForDate(date: string): string | null {
  return /^\d{4}-\d{2}-\d{2}$/.test(date) ? `backups/${date}.zip` : null;
}

export interface BackupListItem {
  date: string;
  size: number;
  madeAt: Date;
}

/** The backups in storage, newest first. Only files named like ours: nothing else under `backups/` is touched. */
export async function listBackups(bucket: R2Bucket): Promise<BackupListItem[]> {
  const found: BackupListItem[] = [];
  let cursor: string | undefined;
  do {
    const page = await bucket.list({ prefix: "backups/", cursor });
    for (const object of page.objects) {
      const match = KEY_PATTERN.exec(object.key);
      if (match)
        found.push({ date: match[1] as string, size: object.size, madeAt: object.uploaded });
    }
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  return found.sort((a, b) => (a.date < b.date ? 1 : -1));
}

/** Removes every backup older than the newest `keep`. Returns how many it removed. */
export async function pruneBackups(bucket: R2Bucket, keep: number = BACKUP_KEEP): Promise<number> {
  const old = (await listBackups(bucket)).slice(keep);
  for (let i = 0; i < old.length; i += 100) {
    await bucket.delete(old.slice(i, i + 100).map((item) => `backups/${item.date}.zip`));
  }
  return old.length;
}

interface TableStats {
  rows: number;
  columns: string[];
}

async function* tableLines(
  db: Db,
  table: string,
  columns: string[],
  stats: TableStats,
): AsyncGenerator<Uint8Array> {
  const encoder = new TextEncoder();
  let pending = "";
  for await (const row of backupRows(db, table, columns)) {
    stats.rows += 1;
    pending += `${JSON.stringify(row)}\n`;
    if (pending.length >= CHUNK_BYTES) {
      yield encoder.encode(pending);
      pending = "";
    }
  }
  if (pending) yield encoder.encode(pending);
}

function readme(madeAt: Date): string {
  return `A backup of your AltPress database, made ${madeAt.toISOString()}.

schema.sql
  The statements that make every table and index.

data/
  One file for each table. Each line is one row as JSON.

manifest.json
  How many rows each table has, and what was left out.

Left out on purpose: sign-in sessions, magic links, the tokens and password of a sign-in provider, and the hashes of confirm links that were still waiting. Your Resend, payment and model keys are in here only in encrypted form. The key that opens them is a Worker secret and is never in a backup. Keep it, or the encrypted values cannot be read.

Pictures are not in this file. They stay in your R2 storage. The export zip has copies of them.

This file holds every subscriber's email address. Keep it private.
`;
}

async function* backupFiles(
  db: Db,
  madeAt: Date,
  totals: { tables: number; rows: number },
): AsyncGenerator<ZipFile> {
  const tables = await listBackupTables(db);
  yield { name: "README.txt", data: readme(madeAt), modified: madeAt };
  yield { name: "schema.sql", data: await backupSchema(db, tables), modified: madeAt };
  const stats: Record<string, TableStats> = {};
  for (const table of tables) {
    const columns = await backupColumns(db, table);
    const own: TableStats = { rows: 0, columns };
    stats[table] = own;
    yield {
      name: `data/${table}.ndjson`,
      data: tableLines(db, table, columns, own),
      modified: madeAt,
    };
  }
  totals.tables = tables.length;
  totals.rows = Object.values(stats).reduce((sum, item) => sum + item.rows, 0);
  yield {
    name: "manifest.json",
    data: `${JSON.stringify(
      {
        format: 1,
        madeAt: madeAt.toISOString(),
        tables: stats,
        leftOut: { tables: BACKUP_EXCLUDED_TABLES, columns: BACKUP_EXCLUDED_COLUMNS },
      },
      null,
      2,
    )}\n`,
    modified: madeAt,
  };
}

/**
 * Saves a stream in R2 in parts, because a Worker cannot hold a big file in memory and R2 needs
 * the size of a plain upload up front. A failure stops the upload, so no half file is left.
 * Returns how many bytes were saved.
 */
export async function saveStream(
  bucket: R2Bucket,
  key: string,
  stream: ReadableStream<Uint8Array>,
  partBytes: number = PART_BYTES,
): Promise<number> {
  const upload = await bucket.createMultipartUpload(key, {
    httpMetadata: { contentType: "application/zip" },
  });
  try {
    const parts: R2UploadedPart[] = [];
    const buffer = new Uint8Array(partBytes);
    let filled = 0;
    let total = 0;
    const reader = stream.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      let at = 0;
      while (at < value.length) {
        const take = Math.min(partBytes - filled, value.length - at);
        buffer.set(value.subarray(at, at + take), filled);
        filled += take;
        at += take;
        total += take;
        if (filled === partBytes) {
          parts.push(await upload.uploadPart(parts.length + 1, buffer));
          filled = 0;
        }
      }
    }
    if (filled > 0 || parts.length === 0) {
      parts.push(await upload.uploadPart(parts.length + 1, buffer.subarray(0, filled)));
    }
    await upload.complete(parts);
    return total;
  } catch (error) {
    await upload.abort().catch(() => {});
    throw error;
  }
}

export type BackupResult = "made" | "exists" | "not_yet" | "waiting" | "failed";

/**
 * The night's backup, started by the 5-minute clock (D-096). From 21:00 UTC, if tonight's file is
 * not in R2 yet, it makes it. After a failed try it waits an hour. It never throws: a problem is
 * written to the activity log as `backup.failed` and the clock goes on with its other work.
 * Safe to run twice: the file is only visible once it is whole, and a second run finds it.
 */
export async function runBackup(
  db: Db,
  bucket: R2Bucket,
  now: Date = new Date(),
  options: { partBytes?: number; hourUtc?: number; keep?: number } = {},
): Promise<BackupResult> {
  if (now.getUTCHours() < (options.hourUtc ?? BACKUP_HOUR_UTC)) return "not_yet";
  const key = backupKey(now);
  try {
    if (await bucket.head(key)) return "exists";
    if (await backupFailedSince(db, new Date(now.getTime() - BACKUP_RETRY_MS))) return "waiting";
  } catch {
    return "failed";
  }
  try {
    const totals = { tables: 0, rows: 0 };
    const bytes = await saveStream(
      bucket,
      key,
      zipStream(backupFiles(db, now, totals)),
      options.partBytes,
    );
    await recordBackup(db, { key, tables: totals.tables, rows: totals.rows, bytes }, now);
    await pruneBackups(bucket, options.keep ?? BACKUP_KEEP).catch(() => 0);
    return "made";
  } catch (error) {
    console.error("Backup failed:", error instanceof Error ? error.name : "unknown");
    await recordBackupFailure(db, key, "backup_failed", now).catch(() => {});
    return "failed";
  }
}
