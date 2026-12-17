import type { AgentKeyScope } from "./settings-api";

/** Plain words for each scope (docs/API.md > Scopes). `approval` scopes only ask. A person decides. */
export const SCOPES: { id: AgentKeyScope; label: string; detail: string; approval: boolean }[] = [
  {
    id: "posts:read",
    label: "Read posts",
    detail: "Posts, pages and tags, drafts too.",
    approval: false,
  },
  {
    id: "drafts:write",
    label: "Create and edit drafts",
    detail: "Never a live post.",
    approval: false,
  },
  { id: "media:write", label: "Upload images", detail: "Images and files.", approval: false },
  {
    id: "publish:request",
    label: "Ask to publish",
    detail: "Needs your approval.",
    approval: true,
  },
  {
    id: "send:request",
    label: "Ask to send email",
    detail: "Needs your approval.",
    approval: true,
  },
  {
    id: "subscribers:count",
    label: "See subscriber counts",
    detail: "Numbers only, no emails.",
    approval: false,
  },
  {
    id: "subscribers:read",
    label: "Read subscribers",
    detail: "Names and email addresses.",
    approval: false,
  },
  {
    id: "stats:read",
    label: "Read stats",
    detail: "Post, email and list numbers.",
    approval: false,
  },
  {
    id: "approvals:read",
    label: "See its own requests",
    detail: "The state of what it asked for.",
    approval: false,
  },
];

export function scopeLabel(id: AgentKeyScope): string {
  return SCOPES.find((scope) => scope.id === id)?.label ?? id;
}

/** The address an AI tool connects to. It uses the site's own domain. */
export function mcpAddress(domain: string): string {
  return `https://${domain || "your-site.com"}/mcp`;
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** "Never", "Just now", "5 minutes ago", "3 days ago". Short and the same in every time zone. */
export function lastUsedText(lastUsedAt: string | null, now: Date = new Date()): string {
  if (!lastUsedAt) return "Never";
  const gap = now.getTime() - new Date(lastUsedAt).getTime();
  const plural = (count: number, unit: string) => `${count} ${unit}${count === 1 ? "" : "s"} ago`;
  if (gap < MINUTE) return "Just now";
  if (gap < HOUR) return plural(Math.floor(gap / MINUTE), "minute");
  if (gap < DAY) return plural(Math.floor(gap / HOUR), "hour");
  if (gap < 14 * DAY) return plural(Math.floor(gap / DAY), "day");
  return plural(Math.floor(gap / (7 * DAY)), "week");
}

/** The end of the chosen day in UTC, as the API wants it. An empty or odd value means no end date. */
export function endOfDay(date: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const end = new Date(`${date}T23:59:59.000Z`);
  return Number.isNaN(end.getTime()) ? null : end.toISOString();
}
