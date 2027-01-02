import { call } from "./settings-api";

// The numbers of the Analytics screen (D-171): visits to the public pages, counted on the writer's
// own domain with no cookies. The shapes match `GET /api/v1/analytics/site`.

export type StatsRange = "7d" | "30d" | "90d";

/** The ranges the site keeps data for: raw visits are removed after 90 days. */
export const RANGES: { value: StatsRange; label: string }[] = [
  { value: "7d", label: "7 days" },
  { value: "30d", label: "30 days" },
  { value: "90d", label: "90 days" },
];

export interface SiteStats {
  range: StatsRange;
  from: string;
  to: string;
  totals: {
    visitors: number;
    views: number;
    minutes: number;
    finished: number;
    averageSeconds: number;
  };
  days: { day: string; visitors: number; views: number; minutes: number }[];
  pages: {
    path: string;
    title: string | null;
    views: number;
    visitors: number;
    minutes: number;
    finishedShare: number;
  }[];
  sources: { host: string | null; views: number }[];
  countries: { country: string; views: number }[];
  devices: { mobile: number; tablet: number; desktop: number };
}

export const siteStatsApi = {
  get: async (range: StatsRange) =>
    (await call<{ data: SiteStats }>(`/site?range=${range}`, {}, "/api/v1/analytics")).data,
};

const count = (value: number) => value.toLocaleString("en-US");

/** "45 s", "1 min" or "1 min 35 s". */
export function readTime(seconds: number): string {
  if (seconds < 60) return `${seconds} s`;
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return rest === 0 ? `${minutes} min` : `${minutes} min ${rest} s`;
}

export interface StatTile {
  label: string;
  value: string;
  note: string;
}

/** The four numbers at the top. */
export function statTiles(stats: SiteStats): StatTile[] {
  const { totals } = stats;
  const share = totals.views === 0 ? 0 : Math.round((totals.finished / totals.views) * 100);
  return [
    { label: "Visitors", value: count(totals.visitors), note: "A person counts once a day" },
    { label: "Page views", value: count(totals.views), note: "Every visit to a page" },
    {
      label: "Minutes read",
      value: count(totals.minutes),
      note:
        totals.averageSeconds === 0
          ? "No reading time yet"
          : `Average ${readTime(totals.averageSeconds)} when someone read`,
    },
    {
      label: "Read to the end",
      value: `${share}%`,
      note: `${count(totals.finished)} of ${count(totals.views)} views`,
    },
  ];
}

/** Where a visit came from. A visit with no referrer is direct, or the browser hid where it came from. */
export function sourceLabel(host: string | null): string {
  return host ?? "Direct or unknown";
}

const regionNames =
  typeof Intl.DisplayNames === "function"
    ? new Intl.DisplayNames(["en"], { type: "region", fallback: "code" })
    : null;

/** "India" for "IN". The code itself when the name is not known. */
export function countryLabel(code: string): string {
  try {
    return regionNames?.of(code) ?? code;
  } catch {
    return code;
  }
}

/** The title of a post or page, or its address when it has none (a tag page, for example). */
export function pageLabel(page: { path: string; title: string | null }): string {
  return page.title ?? page.path;
}

export function deviceRows(devices: SiteStats["devices"]) {
  const total = devices.mobile + devices.desktop + devices.tablet;
  const row = (label: string, views: number) => ({
    label,
    views,
    share: total === 0 ? 0 : Math.round((views / total) * 100),
  });
  return [
    row("Phone", devices.mobile),
    row("Computer", devices.desktop),
    row("Tablet", devices.tablet),
  ];
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2027-01-02" as "2 Jan". */
export function shortDay(day: string): string {
  const [, month, date] = day.split("-");
  return `${Number(date)} ${MONTHS[Number(month) - 1] ?? ""}`;
}

/** One bar for each day. A day with visitors always has a small bar, so it is not mistaken for none. */
export function chartBars(days: SiteStats["days"]) {
  const busiest = Math.max(...days.map((day) => day.visitors), 0);
  return days.map((day) => ({
    day: day.day,
    label: shortDay(day.day),
    visitors: day.visitors,
    height:
      day.visitors === 0 || busiest === 0
        ? 0
        : Math.max(Math.round((day.visitors / busiest) * 100), 4),
  }));
}

export function hasVisits(stats: SiteStats): boolean {
  return stats.totals.views > 0;
}
