import { type Approval, askedBy } from "./approvals";
import { type IssueItem, issueWhen, readersLabel } from "./issues";
import { dateLabel, type PostCounts, type PostItem } from "./posts";

/** "Good morning, Kavya". The first name only. No name gives a plain greeting. */
export function greeting(name: string | null | undefined, now: Date = new Date()): string {
  const hour = now.getHours();
  const part = hour < 12 ? "morning" : hour < 18 ? "afternoon" : "evening";
  const first = (name ?? "").trim().split(/\s+/)[0] ?? "";
  return first === "" ? `Good ${part}` : `Good ${part}, ${first}`;
}

/** "Monday 15 December." then what goes out next, if anything is scheduled. */
export function subline(
  next: Pick<PostItem, "title" | "status" | "scheduledAt" | "publishedAt" | "updatedAt"> | null,
  now: Date = new Date(),
  timeZone?: string,
): string {
  const today = new Intl.DateTimeFormat("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone,
  })
    .format(now)
    .replace(",", "");
  if (!next) return `${today}. Nothing is scheduled to go out.`;
  return `${today}. Next out: "${next.title}", ${dateLabel(next, now, timeZone)}.`;
}

export interface Tile {
  label: string;
  /** The big number, already formatted ("4,210", "99.7%", or "–" when there is none). */
  value: string;
  /** One small line under it. */
  note: string;
}

const count = (value: number) => value.toLocaleString("en-US");
const plural = (value: number, word: string) => `${count(value)} ${word}${value === 1 ? "" : "s"}`;
const percent = (part: number, whole: number) => `${((part / whole) * 100).toFixed(1)}%`;

/**
 * The numbers at the top. Someone who cannot see readers (`readers` is null) gets no reader tiles,
 * and `lastSend` is null when nothing was sent. Opens and reading time need analytics (docs/ANALYTICS.md),
 * so they are not here.
 */
export function tiles(input: {
  counts: PostCounts;
  waiting: number;
  readers: { confirmed: number; pending: number } | null;
  lastSend: IssueItem | null;
}): Tile[] {
  const list: Tile[] = [];
  if (input.readers) {
    list.push({
      label: "Subscribers",
      value: count(input.readers.confirmed),
      note: `${count(input.readers.pending)} waiting to confirm`,
    });
  }
  list.push(
    {
      label: "Published",
      value: count(input.counts.published),
      note: `${plural(input.counts.draft, "draft")}, ${count(input.counts.scheduled)} scheduled`,
    },
    {
      label: "Waiting for your OK",
      value: count(input.waiting),
      note: input.waiting > 0 ? "Requests from agents" : "Nothing is waiting",
    },
  );
  if (input.readers) list.push(deliveredTile(input.lastSend));
  return list;
}

function deliveredTile(send: IssueItem | null): Tile {
  const label = "Delivered, last send";
  if (send?.status !== "sent") return { label, value: "–", note: "Nothing sent yet" };
  const { delivered, bounced, complained } = send.delivery ?? {
    delivered: 0,
    bounced: 0,
    complained: 0,
  };
  if (delivered === 0 && bounced === 0 && complained === 0) {
    return { label, value: "–", note: "No report from Resend yet" };
  }
  const problems = [
    bounced > 0 ? `${count(bounced)} bounced` : "",
    complained > 0 ? `${count(complained)} marked as spam` : "",
  ].filter(Boolean);
  return {
    label,
    value: send.recipientCount ? percent(delivered, send.recipientCount) : "–",
    note: problems.length > 0 ? problems.join(", ") : "No bounces or spam reports",
  };
}

export interface SendStat {
  label: string;
  value: string;
  note: string;
}

export interface LastSendCard {
  /** The issue, for the link to its report. */
  issueId: string;
  title: string;
  when: string;
  stats: SendStat[];
  /** Clicks that look like a mail scanner are named, not counted. Null when there were none. */
  scannerNote: string | null;
}

/** The "Last send" card, or null when no email has gone out. */
export function lastSendCard(
  send: IssueItem | null,
  now: Date = new Date(),
  timeZone?: string,
): LastSendCard | null {
  if (send?.status !== "sent") return null;
  const total = send.recipientCount;
  const share = (value: number) => (total ? percent(value, total) : "");
  const delivery = send.delivery;
  const clicks = send.clicks;
  const stat = (label: string, value: number | undefined): SendStat => ({
    label,
    value: value === undefined ? "–" : count(value),
    note: value === undefined ? "" : share(value),
  });
  const filtered = clicks?.filtered ?? 0;
  return {
    issueId: send.id,
    title: `Last send: ${send.postTitle}`,
    when: `${issueWhen(send, now, timeZone)}${total === null ? "" : ` to ${readersLabel(total)}`}`,
    stats: [
      stat("Delivered", delivery?.delivered),
      stat("Bounced", delivery?.bounced),
      stat("Marked as spam", delivery?.complained),
      {
        label: "Link clicks",
        value: clicks ? count(clicks.counted) : "–",
        note: clicks ? "counted" : "",
      },
    ],
    scannerNote:
      filtered > 0
        ? `${count(filtered)} more ${filtered === 1 ? "click looks" : "clicks look"} like a mail scanner and ${filtered === 1 ? "is" : "are"} not counted.`
        : null,
  };
}

export interface NeedsItem {
  key: string;
  kind: "approval" | "agent-draft" | "draft";
  title: string;
  note: string;
  button: string;
  /** Approvals open the Approvals page. A draft opens its editor. */
  postId: string | null;
}

export const NEEDS_LIMIT = 5;

/**
 * What only the writer can do. Requests that wait for approval come first, then drafts that
 * were edited last. At most five rows show, so the card stays short.
 */
export function needsYou(
  approvals: readonly Approval[],
  drafts: readonly PostItem[],
  now: Date = new Date(),
  timeZone?: string,
): NeedsItem[] {
  const fromApprovals: NeedsItem[] = approvals.map((approval) => ({
    key: approval.id,
    kind: "approval",
    title: approval.title,
    note: `${askedBy(approval)} asked for this. Nothing happens until you approve.`,
    button: "Review",
    postId: null,
  }));
  const fromDrafts: NeedsItem[] = drafts.map((post) => ({
    key: post.id,
    kind: post.createdBy === "agent" ? "agent-draft" : "draft",
    title: post.title.trim() === "" ? "Untitled draft" : post.title,
    note:
      post.createdBy === "agent"
        ? `An agent wrote this draft. ${dateLabel(post, now, timeZone)}.`
        : `${dateLabel(post, now, timeZone)}.`,
    button: post.createdBy === "agent" ? "Open" : "Keep writing",
    postId: post.id,
  }));
  return [...fromApprovals, ...fromDrafts].slice(0, NEEDS_LIMIT);
}

export interface SetupStep {
  title: string;
  done: boolean;
  to: "/settings" | "/settings/email" | "/settings/keys" | "/posts";
}

/** What is known about the site. `null` means the caller may not read it, so the step is left out. */
export interface SetupFacts {
  name: string | null;
  resendConnected: boolean | null;
  keyCount: number | null;
  published: number;
}

export function setupSteps(facts: SetupFacts): SetupStep[] {
  const steps: SetupStep[] = [];
  if (facts.name !== null) {
    steps.push({ title: "Name your publication", done: facts.name.trim() !== "", to: "/settings" });
  }
  if (facts.resendConnected !== null) {
    steps.push({
      title: "Connect Resend for email",
      done: facts.resendConnected,
      to: "/settings/email",
    });
  }
  if (facts.keyCount !== null) {
    steps.push({ title: "Make an agent key", done: facts.keyCount > 0, to: "/settings/keys" });
  }
  steps.push({ title: "Publish your first post", done: facts.published > 0, to: "/posts" });
  return steps;
}

/** The fill of the progress bar, in percent. */
export function setupPercent(steps: readonly SetupStep[]): number {
  if (steps.length === 0) return 0;
  return Math.round((steps.filter((step) => step.done).length / steps.length) * 100);
}
