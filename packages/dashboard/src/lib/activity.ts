import { call } from "./settings-api";

export type ActorType = "user" | "agent_key" | "system";

/** One line of the log, as the API sends it. */
export interface ActivityEntry {
  id: string;
  at: string;
  actorType: ActorType;
  actorId: string | null;
  actorName: string | null;
  action: string;
  targetType: string | null;
  targetId: string | null;
  details: Record<string, unknown>;
}

export interface ActivityPage {
  data: ActivityEntry[];
  nextCursor: string | null;
}

export interface ActivityFilters {
  who: "" | ActorType;
  kind: string;
  days: number;
}

export const DEFAULT_FILTERS: ActivityFilters = { who: "", kind: "", days: 7 };

export const WHO_OPTIONS: readonly { value: ActivityFilters["who"]; label: string }[] = [
  { value: "", label: "Who: everyone" },
  { value: "user", label: "Who: people" },
  { value: "agent_key", label: "Who: agent keys" },
  { value: "system", label: "Who: AltPress" },
];

export const KIND_OPTIONS: readonly { value: string; label: string }[] = [
  { value: "", label: "Kind: all" },
  { value: "post", label: "Kind: posts" },
  { value: "key", label: "Kind: agent keys" },
  { value: "settings", label: "Kind: settings" },
  { value: "secret", label: "Kind: secrets" },
];

export const RANGE_OPTIONS: readonly { value: number; label: string }[] = [
  { value: 1, label: "Last 24 hours" },
  { value: 7, label: "Last 7 days" },
  { value: 30, label: "Last 30 days" },
  { value: 365, label: "Last year" },
];

export const activityApi = {
  list: (filters: ActivityFilters, cursor: string | null) => {
    const query = new URLSearchParams({ limit: "50", days: String(filters.days) });
    if (filters.who) query.set("who", filters.who);
    if (filters.kind) query.set("kind", filters.kind);
    if (cursor) query.set("cursor", cursor);
    return call<ActivityPage>(`?${query}`, {}, "/api/v1/activity");
  },
};

function text(value: unknown): string {
  return typeof value === "string" ? value : "";
}

/** What happened, in plain words. An action we have no words for shows its own name. */
export function describe(entry: Pick<ActivityEntry, "action" | "targetId" | "details">): string {
  switch (entry.action) {
    case "post.draft_created":
      return "Made a draft";
    case "post.published":
      return "Published a post";
    case "post.unpublished":
      return "Took a post down";
    case "post.updated":
      return "Edited a post";
    case "post.deleted":
      return "Deleted a post";
    case "post.restored":
      return "Brought a post back from the trash";
    case "post.purged":
      return "Removed a post from the trash for good";
    case "tag.created":
      return "Made a tag";
    case "media.uploaded":
      return "Added a picture";
    case "approval.requested":
      return "Asked for approval";
    case "key.created":
      return `Made the agent key "${text(entry.details.name)}"`;
    case "key.revoked":
      return `Revoked the agent key "${text(entry.details.name)}"`;
    case "settings.updated":
      return entry.targetId ? `Changed the setting ${entry.targetId}` : "Changed a setting";
    case "backup.created":
      return "Made the nightly backup";
    case "backup.failed":
      return "The nightly backup failed. It tries again in an hour";
    case "backup.downloaded":
      return "Downloaded a backup";
    case "secret.saved":
      return entry.targetId ? `Saved the secret ${entry.targetId}` : "Saved a secret";
    default:
      return entry.action;
  }
}

export interface WhoView {
  name: string;
  kind: "person" | "agent" | "system";
}

export function whoView(entry: Pick<ActivityEntry, "actorType" | "actorName">): WhoView {
  if (entry.actorType === "system") return { name: "AltPress", kind: "system" };
  if (entry.actorType === "agent_key") {
    return { name: entry.actorName ?? "An agent key that is gone", kind: "agent" };
  }
  return { name: entry.actorName ?? "Someone who left", kind: "person" };
}

function day(date: Date, timeZone?: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone,
  }).format(date);
}

function clock(date: Date, timeZone?: string): string {
  return new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", timeZone }).format(
    date,
  );
}

function dayKey(date: Date, timeZone?: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone }).format(date);
}

/** "Today 10:04 AM", "Yesterday 8:12 PM", "Sat 13 Dec, 7:06 AM". The year shows for an older year. */
export function whenLabel(iso: string, now: Date = new Date(), timeZone?: string): string {
  const at = new Date(iso);
  const time = clock(at, timeZone);
  if (dayKey(at, timeZone) === dayKey(now, timeZone)) return `Today ${time}`;
  if (dayKey(at, timeZone) === dayKey(new Date(now.getTime() - 86_400_000), timeZone)) {
    return `Yesterday ${time}`;
  }
  const sameYear = dayKey(at, timeZone).slice(0, 4) === dayKey(now, timeZone).slice(0, 4);
  const year = sameYear ? "" : ` ${dayKey(at, timeZone).slice(0, 4)}`;
  return `${day(at, timeZone)}${year}, ${time}`;
}
