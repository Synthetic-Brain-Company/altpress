import { scheduleLabel } from "./editor";
import { call } from "./settings-api";

export type IssueStatus = "queued" | "sending" | "sent" | "failed";

export interface IssueItem {
  id: string;
  postId: string;
  postTitle: string;
  status: IssueStatus;
  scheduledFor: string | null;
  sentAt: string | null;
  recipientCount: number | null;
  failure: string;
  createdAt: string;
}

export interface IssuesPage {
  data: IssueItem[];
  nextCursor: string | null;
}

export const ISSUES_PAGE_SIZE = 25;

export const issuesApi = {
  list: (cursor: string | null) => {
    const query = new URLSearchParams({ limit: String(ISSUES_PAGE_SIZE) });
    if (cursor) query.set("cursor", cursor);
    return call<IssuesPage>(`?${query}`, {}, "/api/v1/issues");
  },
  /** The issue of one post, or null if it was never emailed. */
  forPost: async (postId: string): Promise<IssueItem | null> => {
    const query = new URLSearchParams({ postId, limit: "1" });
    const page = await call<IssuesPage>(`?${query}`, {}, "/api/v1/issues");
    return page.data[0] ?? null;
  },
  /** Sends the post as an email to the signed-in person only. The address is never sent. */
  test: (postId: string) =>
    call<{ sent: true }>(
      "/test",
      { method: "POST", body: JSON.stringify({ postId }) },
      "/api/v1/issues",
    ),
  /** Queues the email. Without `scheduledAt` it goes out as soon as the send starts. */
  send: (postId: string, scheduledAt?: string) =>
    call<IssueItem>(
      "",
      {
        method: "POST",
        body: JSON.stringify(scheduledAt ? { postId, scheduledAt } : { postId }),
      },
      "/api/v1/issues",
    ),
};

export interface IssueStatusView {
  label: string;
  tone: "waiting" | "working" | "good" | "bad";
}

/** The word on a status chip. Every status has a word and an icon, never colour alone. */
export function issueStatusView(
  item: Pick<IssueItem, "status" | "scheduledFor">,
  now: Date = new Date(),
): IssueStatusView {
  switch (item.status) {
    case "queued":
      return item.scheduledFor && new Date(item.scheduledFor).getTime() > now.getTime()
        ? { label: "Scheduled", tone: "waiting" }
        : { label: "Waiting to send", tone: "waiting" };
    case "sending":
      return { label: "Sending", tone: "working" };
    case "sent":
      return { label: "Sent", tone: "good" };
    case "failed":
      return { label: "Failed", tone: "bad" };
  }
}

/** "Sent Wed 16 Dec, 7:00 AM", "Goes out Wed 16 Dec, 7:00 AM", or the day it was asked for. */
export function issueWhen(
  item: Pick<IssueItem, "status" | "scheduledFor" | "sentAt" | "createdAt">,
  now: Date = new Date(),
  timeZone?: string,
): string {
  if (item.status === "sent" && item.sentAt) {
    return `Sent ${scheduleLabel(item.sentAt, now, timeZone)}`;
  }
  if (item.status === "queued" && item.scheduledFor && new Date(item.scheduledFor) > now) {
    return `Goes out ${scheduleLabel(item.scheduledFor, now, timeZone)}`;
  }
  return `Asked ${scheduleLabel(item.createdAt, now, timeZone)}`;
}

/** "1 reader", "4,210 readers". */
export function readersLabel(count: number): string {
  return `${count.toLocaleString("en-US")} ${count === 1 ? "reader" : "readers"}`;
}

/** The one button of the email panel. It says what will happen and to how many. */
export function sendButtonLabel(readers: number, scheduleText: string | null): string {
  return scheduleText === null
    ? `Send to ${readersLabel(readers)}`
    : `Schedule for ${readersLabel(readers)}`;
}

/** The short note next to a post that was already emailed. */
export function emailedNote(item: Pick<IssueItem, "status" | "recipientCount">): string {
  switch (item.status) {
    case "queued":
      return "Email is waiting to go out";
    case "sending":
      return "Email is going out";
    case "sent":
      return item.recipientCount === null
        ? "Emailed to your readers"
        : `Emailed to ${readersLabel(item.recipientCount)}`;
    case "failed":
      return "Email failed";
  }
}

/** What the panel says after a test email went out. */
export const TEST_SENT_NOTE =
  "Test sent to your own address. It can take a minute to arrive. Check your spam folder too.";

export const NEWSLETTER_EMPTY = {
  title: "No issues yet",
  text: "Open a post that is live and press Email to readers. Each issue you send is listed here.",
};

/** True while a send is still on its way, so the page keeps looking. */
export function anyOpen(items: readonly Pick<IssueItem, "status">[]): boolean {
  return items.some((item) => item.status === "queued" || item.status === "sending");
}
