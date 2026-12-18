import { type Approval, askedBy } from "./approvals";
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
  value: number;
}

/** The four numbers at the top. They come from posts and approvals, the only data that exists yet. */
export function tiles(counts: PostCounts, waiting: number): Tile[] {
  return [
    { label: "Published", value: counts.published },
    { label: "Drafts", value: counts.draft },
    { label: "Scheduled", value: counts.scheduled },
    { label: "Waiting for your OK", value: waiting },
  ];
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
