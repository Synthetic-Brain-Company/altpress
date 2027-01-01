import type { IssueItem } from "./issues";

/** One link of a sent email as the report shows it (D-167). */
export interface LinkReport {
  position: number;
  url: string;
  clicks: number;
  filteredClicks: number;
}

/** An issue with its links. The numbers are in `delivery` and `clicks`. */
export type IssueReport = IssueItem & { links: LinkReport[] };

export interface ReportNumber {
  label: string;
  value: string;
  note: string;
}

const count = (value: number) => value.toLocaleString("en-US");

/** What the post report of the design shows that needs analytics, which is not built (D-141). */
export const NOT_COUNTED_YET = [
  "Human opens",
  "Finished reads",
  "How far people read",
  "Where web readers came from",
] as const;

/** The big numbers at the top. An email that was not sent has none. */
export function reportNumbers(report: IssueReport): ReportNumber[] {
  if (report.status !== "sent") return [];
  const delivery = report.delivery ?? { delivered: 0, bounced: 0, complained: 0 };
  const clicks = report.clicks ?? { counted: 0, filtered: 0 };
  const recipients = report.recipientCount ?? 0;
  const silent = delivery.delivered === 0 && delivery.bounced === 0 && delivery.complained === 0;
  return [
    {
      label: "Sent to",
      value: count(recipients),
      note: recipients === 1 ? "confirmed reader" : "confirmed readers",
    },
    {
      label: "Delivered",
      value: count(delivery.delivered),
      note: silent ? "No report from Resend yet" : "Resend says these arrived",
    },
    { label: "Bounced", value: count(delivery.bounced), note: "permanent failures" },
    { label: "Marked as spam", value: count(delivery.complained), note: "readers who reported it" },
    {
      label: "Verified clicks",
      value: count(clicks.counted),
      note:
        clicks.filtered > 0
          ? `${count(clicks.filtered)} more look like a mail scanner`
          : clicks.counted === 1
            ? "link click"
            : "link clicks",
    },
  ];
}

const MAX_SHOWN = 60;

/** "example.test/a/b" for an address: no scheme, cut to one line. */
export function shortUrl(url: string): string {
  let text: string;
  try {
    const parsed = new URL(url);
    const path = parsed.pathname === "/" ? "" : parsed.pathname;
    text = `${parsed.host}${path}${parsed.search}`;
  } catch {
    return url;
  }
  return text.length > MAX_SHOWN ? `${text.slice(0, MAX_SHOWN - 1)}…` : text;
}

export interface LinkRow {
  position: number;
  url: string;
  shown: string;
  clicks: number;
  scanner: number;
  /** Whole percent of the verified clicks that went to this link. */
  share: number;
}

/** The links in the order of the email, each with its share of the verified clicks. */
export function linkRows(report: IssueReport): LinkRow[] {
  const total = report.links.reduce((sum, link) => sum + link.clicks, 0);
  return report.links.map((link) => ({
    position: link.position,
    url: link.url,
    shown: shortUrl(link.url),
    clicks: link.clicks,
    scanner: link.filteredClicks,
    share: total === 0 ? 0 : Math.round((link.clicks / total) * 100),
  }));
}
