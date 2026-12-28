import { CoreError } from "./errors";

export type Role = "owner" | "editor" | "author" | "reader";

/** The scopes in docs/API.md. A key gets scopes, never a role. */
export type Scope =
  | "posts:read"
  | "drafts:write"
  | "media:write"
  | "publish:request"
  | "send:request"
  | "subscribers:count"
  | "subscribers:read"
  | "stats:read"
  | "approvals:read";

export type Actor =
  | { type: "user"; id: string; role: Role }
  | { type: "agent_key"; id: string; scopes: readonly Scope[] }
  | { type: "system" };

/** One name for each row of the role table in docs/ARCHITECTURE.md. */
export type Action =
  | "drafts.write"
  | "media.upload"
  | "posts.read"
  | "posts.edit_any"
  | "posts.publish"
  | "issues.send"
  | "subscribers.read"
  | "subscribers.count"
  | "agents.run"
  | "subscribers.export"
  | "subscribers.erase"
  | "settings.manage"
  | "keys.manage"
  | "approvals.read"
  | "approvals.decide"
  | "activity.read"
  | "exports.create"
  | "backups.read"
  | "imports.create"
  | "subscribers.invite";

/** "needs_approval" means a person must approve first. The approval gate comes in a later PR. */
export type Decision = "allow" | "needs_approval" | "deny";

export interface DecideContext {
  /** For a draft or post: is it being made now, does the actor own it, or does someone else? */
  resource?: "new" | "own" | "other";
  /** The owner's setting that lets an Author publish their own posts. */
  authorsMayPublish?: boolean;
}

const EDITOR_ACTIONS: readonly Action[] = [
  "drafts.write",
  "media.upload",
  "posts.read",
  "posts.edit_any",
  "posts.publish",
  "issues.send",
  "subscribers.read",
  "subscribers.count",
  // A person starts a helper agent. A key never does (D-111).
  "agents.run",
  "approvals.read",
  "approvals.decide",
];

/** Which scope lets a key start which action, and what happens next. */
const KEY_RULES: Partial<Record<Action, { scope: Scope; decision: Decision }>> = {
  "drafts.write": { scope: "drafts:write", decision: "allow" },
  "media.upload": { scope: "media:write", decision: "allow" },
  "posts.read": { scope: "posts:read", decision: "allow" },
  // A key may read only its own requests. The list filters for that.
  "approvals.read": { scope: "approvals:read", decision: "allow" },
  "posts.publish": { scope: "publish:request", decision: "needs_approval" },
  "issues.send": { scope: "send:request", decision: "needs_approval" },
  "subscribers.read": { scope: "subscribers:read", decision: "allow" },
  // Only how many people have each status. No address, no name (D-110).
  "subscribers.count": { scope: "subscribers:count", decision: "allow" },
};

/** The one place that says who may do what. Anything not listed here is refused. */
export function decide(actor: Actor, action: Action, context: DecideContext = {}): Decision {
  if (actor.type === "system") return "deny";

  if (actor.type === "agent_key") {
    const rule = KEY_RULES[action];
    return rule && actor.scopes.includes(rule.scope) ? rule.decision : "deny";
  }

  switch (actor.role) {
    case "owner":
      return "allow";
    case "editor":
      return EDITOR_ACTIONS.includes(action) ? "allow" : "deny";
    case "author":
      // An author may open the list. The list itself shows only their own posts.
      if (action === "posts.read") return "allow";
      // An author adds pictures to their own drafts, so they may upload.
      if (action === "media.upload") return "allow";
      if (action === "drafts.write") {
        return context.resource === "new" || context.resource === "own" ? "allow" : "deny";
      }
      if (action === "posts.publish") {
        return context.resource === "own" && context.authorsMayPublish === true ? "allow" : "deny";
      }
      return "deny";
    default:
      return "deny";
  }
}

/** Throws unless the actor may do the action right now. Use it at the top of every service function. */
export function assertAllowed(actor: Actor, action: Action, context: DecideContext = {}): void {
  if (decide(actor, action, context) !== "allow") {
    throw new CoreError("not_allowed", "You do not have permission to do this.");
  }
}
