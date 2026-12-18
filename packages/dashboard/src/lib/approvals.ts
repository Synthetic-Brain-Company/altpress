import { call } from "./settings-api";

/** One request that waits for a person, as the API sends it. */
export interface Approval {
  id: string;
  kind: string;
  status: "waiting" | "approved" | "rejected" | "expired";
  targetType: string;
  targetId: string;
  title: string;
  willHappen: string;
  /** Plain text from the requester. Never put it in the page as HTML. */
  preview: string;
  requestedBy: { type: "user" | "agent_key"; id: string; name: string | null };
  /** For a request to publish: the time the post goes live once approved. Null means at once. */
  scheduledFor: string | null;
  decidedAt: string | null;
  createdAt: string;
  expiresAt: string;
}

export interface ApprovalPage {
  data: Approval[];
  nextCursor: string | null;
  counts: { waiting: number };
}

const JSON_BODY = { body: "{}" };

export const approvalsApi = {
  waiting: () => call<ApprovalPage>("?status=waiting&limit=50", {}, "/api/v1/approvals"),
  approve: (id: string) =>
    call<Approval>(`/${id}/approve`, { method: "POST", ...JSON_BODY }, "/api/v1/approvals"),
  reject: (id: string) =>
    call<Approval>(`/${id}/reject`, { method: "POST", ...JSON_BODY }, "/api/v1/approvals"),
};

const KINDS: Record<string, { label: string; approve: string }> = {
  "posts.publish": { label: "Publish a post", approve: "Approve and publish" },
  "issues.send": { label: "Send an email", approve: "Approve and send" },
};

/** What the request is, in words. A kind we have no words for shows its own name. */
export function kindLabel(kind: string): string {
  return KINDS[kind]?.label ?? kind;
}

/** The main button says what will happen. */
export function approveLabel(kind: string): string {
  return KINDS[kind]?.approve ?? "Approve";
}

/** Who asked, in words. A key that is gone has no name. */
export function askedBy(approval: Pick<Approval, "requestedBy">): string {
  const { type, name } = approval.requestedBy;
  if (type === "agent_key") return name ? `Agent key: ${name}` : "An agent key that is gone";
  return name ?? "Someone who left";
}

/** "just now", "8 min ago", "3 h ago", "2 days ago". */
export function ago(iso: string, now: Date = new Date()): string {
  const minutes = Math.floor((now.getTime() - new Date(iso).getTime()) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 24 * 60) return `${Math.floor(minutes / 60)} h ago`;
  const days = Math.floor(minutes / (24 * 60));
  return days === 1 ? "1 day ago" : `${days} days ago`;
}

/** The line under the page title. */
export function queueSummary(count: number): string {
  if (count === 0) return "Nothing is waiting for you.";
  const things = count === 1 ? "1 thing" : `${count} things`;
  return `${things} made by agents that ${count === 1 ? "needs" : "need"} your OK. Nothing here reaches readers until you approve it.`;
}

/**
 * The key a person pressed, as an action. J and K move, A approves, R rejects, E edits.
 * Nothing happens while they type in a field, or hold Ctrl, Alt or Meta.
 */
export function shortcutFor(event: {
  key: string;
  ctrlKey: boolean;
  altKey: boolean;
  metaKey: boolean;
  target: unknown;
}): "next" | "previous" | "approve" | "reject" | "edit" | null {
  if (event.ctrlKey || event.altKey || event.metaKey) return null;
  const target = event.target as { tagName?: string; isContentEditable?: boolean } | null;
  const tag = target?.tagName?.toLowerCase();
  if (tag === "input" || tag === "textarea" || tag === "select" || target?.isContentEditable) {
    return null;
  }
  switch (event.key.toLowerCase()) {
    case "j":
      return "next";
    case "k":
      return "previous";
    case "a":
      return "approve";
    case "r":
      return "reject";
    case "e":
      return "edit";
    default:
      return null;
  }
}
