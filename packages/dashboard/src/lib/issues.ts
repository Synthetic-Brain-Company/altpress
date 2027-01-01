import { scheduleLabel } from "./editor";
import type { IssueReport } from "./issue-report";
import { call } from "./settings-api";

/** `cancelled` is a send that a person stopped. */
export type IssueStatus = "queued" | "sending" | "sent" | "failed" | "cancelled";

export interface IssueItem {
  id: string;
  postId: string;
  postTitle: string;
  status: IssueStatus;
  scheduledFor: string | null;
  sentAt: string | null;
  recipientCount: number | null;
  failure: string;
  /** What Resend reported. Only the list has it (D-086). */
  delivery?: DeliveryCounts;
  /** Clicks on the links of the email, counted by our own redirect (D-091). Only the list has it. */
  clicks?: ClickCounts;
  createdAt: string;
}

export interface ClickCounts {
  counted: number;
  filtered: number;
}

export interface DeliveryCounts {
  delivered: number;
  bounced: number;
  complained: number;
}

/** Is the sender address on a domain that Resend has verified? Advice only: it blocks nothing. */
export type SenderCheckState =
  "ok" | "not_verified" | "unknown_domain" | "test_domain" | "not_set_up";

export interface SenderCheck {
  state: SenderCheckState;
  domain: string;
  /** One plain sentence. */
  message: string;
}

/** What the email preview screen shows. The subject and preview text are what readers will see. */
export interface EmailPreviewItem {
  subject: string;
  preview: string;
  html: string;
  text: string;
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
  /** Asks Resend whether the sender address is on a verified domain. */
  senderCheck: () => call<SenderCheck>("/sender-check", {}, "/api/v1/issues"),
  /** Sends the post as an email to the signed-in person only. The address is never sent. */
  test: (postId: string) =>
    call<{ sent: true }>(
      "/test",
      { method: "POST", body: JSON.stringify({ postId }) },
      "/api/v1/issues",
    ),
  /** The post as an email, built and not sent. For the email preview screen. */
  preview: (postId: string) =>
    call<EmailPreviewItem>(
      "/preview",
      { method: "POST", body: JSON.stringify({ postId }) },
      "/api/v1/issues",
    ),
  /** One issue with its delivery and click numbers and each of its links (D-167). */
  report: async (id: string) =>
    (await call<{ data: IssueReport }>(`/${encodeURIComponent(id)}`, {}, "/api/v1/issues")).data,
  /** Stops a send that has not begun. The answer is the issue, now `cancelled`. */
  cancel: (id: string) =>
    call<IssueItem>(`/${id}/cancel`, { method: "POST", body: "{}" }, "/api/v1/issues"),
  /** Starts a failed or cancelled send again, as a new try. The answer is the issue, `queued`. */
  retry: (id: string) =>
    call<IssueItem>(`/${id}/retry`, { method: "POST", body: "{}" }, "/api/v1/issues"),
  /** Queues the email. Without `scheduledAt` it goes out as soon as the send starts. */
  send: (postId: string, scheduledAt?: string, topicId?: string) =>
    call<IssueItem>(
      "",
      {
        method: "POST",
        body: JSON.stringify({
          postId,
          ...(scheduledAt ? { scheduledAt } : {}),
          ...(topicId ? { topicId } : {}),
        }),
      },
      "/api/v1/issues",
    ),
};

export interface IssueStatusView {
  label: string;
  tone: "waiting" | "working" | "good" | "bad" | "stopped";
}

/** The word on a status chip. Every status has a word and an icon, never colour alone. */
export function issueStatusView(
  item: Pick<IssueItem, "status" | "scheduledFor">,
  now: Date = new Date(),
): IssueStatusView {
  switch (item.status) {
    case "queued":
    case "sending":
      // A run marks the issue "sending" at once and then waits for the send time.
      if (item.scheduledFor && new Date(item.scheduledFor).getTime() > now.getTime()) {
        return { label: "Scheduled", tone: "waiting" };
      }
      return item.status === "queued"
        ? { label: "Waiting to send", tone: "waiting" }
        : { label: "Sending", tone: "working" };
    case "sent":
      return { label: "Sent", tone: "good" };
    case "failed":
      return { label: "Failed", tone: "bad" };
    case "cancelled":
      return { label: "Cancelled", tone: "stopped" };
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
  if (
    (item.status === "queued" || item.status === "sending") &&
    item.scheduledFor &&
    new Date(item.scheduledFor) > now
  ) {
    return `Goes out ${scheduleLabel(item.scheduledFor, now, timeZone)}`;
  }
  return `Asked ${scheduleLabel(item.createdAt, now, timeZone)}`;
}

/** "1 reader", "4,210 readers". */
export function readersLabel(count: number): string {
  return `${count.toLocaleString("en-US")} ${count === 1 ? "reader" : "readers"}`;
}

/**
 * One plain line about what Resend reported for a sent email, or null when there is nothing to
 * say (not sent yet, or the list did not carry the numbers). Opens and clicks are not counted here:
 * Resend cannot tell a person from a machine (docs/ANALYTICS.md).
 */
export function deliveryNote(item: Pick<IssueItem, "status" | "delivery">): string | null {
  if (item.status !== "sent" || !item.delivery) return null;
  const { delivered, bounced, complained } = item.delivery;
  if (delivered === 0 && bounced === 0 && complained === 0) return "No report from Resend yet";
  const parts = [`${delivered.toLocaleString("en-US")} delivered`];
  if (bounced > 0) parts.push(`${bounced.toLocaleString("en-US")} bounced`);
  if (complained > 0) parts.push(`${complained.toLocaleString("en-US")} marked as spam`);
  return parts.join(", ");
}

/**
 * One plain line about the clicks on a sent email, or null when there is nothing to say (not sent
 * yet, or the list did not carry the numbers). Clicks that look like a mail scanner are left out
 * of the main number and named, so the writer knows how sure the number is (docs/ANALYTICS.md).
 * Opens are not counted: they need the reader's consent.
 */
export function clickNote(item: Pick<IssueItem, "status" | "clicks">): string | null {
  if (item.status !== "sent" || !item.clicks) return null;
  const { counted, filtered } = item.clicks;
  if (counted === 0 && filtered === 0) return "No link clicks yet";
  const clicks = `${counted.toLocaleString("en-US")} link ${counted === 1 ? "click" : "clicks"}`;
  if (filtered === 0) return clicks;
  return `${clicks}, and ${filtered.toLocaleString("en-US")} more that look like a mail scanner`;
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
    case "cancelled":
      return "Email was cancelled";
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

/** A scheduled send that has not begun can be stopped. The site has the last word. */
export function canCancel(
  item: Pick<IssueItem, "status" | "scheduledFor">,
  now: Date = new Date(),
): boolean {
  return (
    (item.status === "queued" || item.status === "sending") &&
    item.scheduledFor !== null &&
    new Date(item.scheduledFor).getTime() > now.getTime()
  );
}

/** The word on the button that starts a stopped send again, or null if there is nothing to start. */
export function retryLabel(item: Pick<IssueItem, "status">): string | null {
  if (item.status === "failed") return "Try again";
  if (item.status === "cancelled") return "Send again";
  return null;
}

/** What the confirm button says: who gets it and when. A time that has passed means now. */
export function retryConfirmLabel(
  readers: number,
  item: Pick<IssueItem, "scheduledFor">,
  now: Date = new Date(),
  timeZone?: string,
): string {
  const later = item.scheduledFor && new Date(item.scheduledFor).getTime() > now.getTime();
  return later
    ? `Send to ${readersLabel(readers)} on ${scheduleLabel(item.scheduledFor as string, now, timeZone)}`
    : `Send to ${readersLabel(readers)} now`;
}
