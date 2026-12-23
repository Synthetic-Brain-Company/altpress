import { sizeLabel } from "./export";
import { call } from "./settings-api";

export interface BackupItem {
  /** `2026-12-23`. */
  date: string;
  size: number;
  madeAt: string;
}

export interface BackupList {
  data: BackupItem[];
  /** How many nightly backups are kept. */
  keep: number;
  /** The backup starts at this hour (UTC) or later. */
  hourUtc: number;
}

export const backupsApi = {
  list: () => call<BackupList>("", {}, "/api/v1/backups"),
};

/** The file a Download link points at. The server sends it as an attachment, owner only. */
export function backupUrl(date: string): string {
  return `/api/v1/backups/${encodeURIComponent(date)}.zip`;
}

/** "Wed, 23 Dec 2026". The date is a UTC day, and the label says so by showing the day only. */
export function backupDayLabel(date: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${date}T00:00:00Z`));
}

/** One plain sentence about the state of the backups. */
export function backupStatus(list: BackupList, now: Date = new Date()): string {
  const latest = list.data[0];
  if (!latest) {
    return "No backup yet. The first one is made tonight, after the clock passes the backup hour.";
  }
  const days = Math.floor((now.getTime() - new Date(latest.madeAt).getTime()) / 86_400_000);
  const age = days < 1 ? "in the last day" : days === 1 ? "1 day ago" : `${days} days ago`;
  return `Backups are on. The last one was made ${age} and is ${sizeLabel(latest.size)}.`;
}

/** The plan in words: when it runs and how long copies are kept. */
export function backupPlan(list: BackupList): string {
  const hour = `${String(list.hourUtc).padStart(2, "0")}:00 UTC`;
  return `Made once a night, after ${hour}. The newest ${list.keep} are kept in your own R2 storage.`;
}
