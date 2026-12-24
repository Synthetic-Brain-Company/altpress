import { call } from "./settings-api";

export type SubscriberStatus = "confirmed" | "pending" | "unsubscribed" | "bounced" | "complained";

export interface SubscriberItem {
  id: string;
  email: string;
  status: SubscriberStatus;
  source: string;
  joinedAt: string;
  confirmedAt: string | null;
  /** Said yes to reading insights and did not take it back (D-092). */
  readingInsights: boolean;
}

export interface SubscribersPage {
  data: SubscriberItem[];
  nextCursor: string | null;
}

export interface SubscriberCounts {
  total: number;
  byStatus: Record<SubscriberStatus, number>;
}

export const SUBSCRIBERS_PAGE_SIZE = 25;

/** The tabs, in the order the writer cares about. "Marked as spam" is a complaint in Resend's words. */
export const SUBSCRIBER_TABS: readonly { id: SubscriberStatus; label: string }[] = [
  { id: "confirmed", label: "Confirmed" },
  { id: "pending", label: "Waiting to confirm" },
  { id: "unsubscribed", label: "Unsubscribed" },
  { id: "bounced", label: "Bounced" },
  { id: "complained", label: "Marked as spam" },
];

export const subscribersApi = {
  list: (status: SubscriberStatus, cursor: string | null) => {
    const query = new URLSearchParams({ status, limit: String(SUBSCRIBERS_PAGE_SIZE) });
    if (cursor) query.set("cursor", cursor);
    return call<SubscribersPage>(`?${query}`, {}, "/api/v1/subscribers");
  },
  count: () => call<SubscriberCounts>("/count", {}, "/api/v1/subscribers"),
  erase: (id: string) =>
    call<{ ok: true }>(`/${encodeURIComponent(id)}`, { method: "DELETE" }, "/api/v1/subscribers"),
};

/** The file the Export button downloads. The server sends it as an attachment, owner only. */
export const SUBSCRIBERS_EXPORT_URL = "/api/v1/subscribers/export.csv";

/** Only the Owner may export or erase. The server checks it again. */
export function canEraseSubscribers(role: unknown): boolean {
  return role === "owner";
}

/** What the owner reads before an erase is confirmed. Plain words: what goes, what stays. */
export function eraseWarning(email: string): string {
  return `Erase ${email}? We remove this reader from your list, from Resend and from every saved choice. We keep a one-way mark of the address, not the address, so an old file cannot add them back. You cannot undo this.`;
}

/** The word on a status chip. It is always shown with an icon, never colour alone. */
export function statusLabel(status: SubscriberStatus): string {
  return SUBSCRIBER_TABS.find((tab) => tab.id === status)?.label ?? status;
}

/** Where the reader signed up. Only the site form exists today, so other words are shown as they are. */
export function sourceLabel(source: string): string {
  if (source === "site") return "Sign-up form";
  if (source === "substack") return "Imported from Substack";
  if (source === "csv") return "Imported from a CSV file";
  return source;
}

/** "just now", "8 min ago", "3 h ago", "2 days ago". */
export function ageLabel(at: string, now: Date = new Date()): string {
  const minutes = Math.floor((now.getTime() - new Date(at).getTime()) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 24 * 60) return `${Math.floor(minutes / 60)} h ago`;
  const days = Math.floor(minutes / (24 * 60));
  return days === 1 ? "1 day ago" : `${days} days ago`;
}

/** What an empty tab says. Each one tells the writer what the tab is for. */
export function emptyText(status: SubscriberStatus): { title: string; text: string } {
  switch (status) {
    case "confirmed":
      return {
        title: "No readers yet",
        text: "When someone signs up and clicks the link in the confirm email, they appear here.",
      };
    case "pending":
      return {
        title: "Nobody is waiting",
        text: "People who signed up but have not clicked the confirm link yet appear here.",
      };
    case "unsubscribed":
      return { title: "Nobody has unsubscribed", text: "Readers who leave appear here." };
    case "bounced":
      return {
        title: "No bounced addresses",
        text: "Addresses that could not be reached for good appear here. They are not mailed again.",
      };
    case "complained":
      return {
        title: "Nobody marked a mail as spam",
        text: "Readers who mark a mail as spam appear here. They are not mailed again.",
      };
  }
}
