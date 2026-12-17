import { describe, expect, it } from "vitest";
import {
  type Action,
  type Actor,
  type Decision,
  decide,
  type Scope,
} from "../../packages/core/src/index";

// Written out by hand from docs/ARCHITECTURE.md (roles) and docs/API.md (scopes).
// It does not read the code under test, so a wrong rule in the code cannot hide here.

const owner: Actor = { type: "user", id: "usr_owner", role: "owner" };
const editor: Actor = { type: "user", id: "usr_editor", role: "editor" };
const author: Actor = { type: "user", id: "usr_author", role: "author" };
const reader: Actor = { type: "user", id: "usr_reader", role: "reader" };
const system: Actor = { type: "system" };
const keyWith = (...scopes: Scope[]): Actor => ({ type: "agent_key", id: "key_one", scopes });

const ALL_SCOPES: Scope[] = [
  "posts:read",
  "drafts:write",
  "media:write",
  "publish:request",
  "send:request",
  "subscribers:count",
  "subscribers:read",
  "stats:read",
  "approvals:read",
];

const ALL_ACTIONS: Action[] = [
  "drafts.write",
  "posts.edit_any",
  "posts.publish",
  "issues.send",
  "subscribers.read",
  "subscribers.export",
  "settings.manage",
  "keys.manage",
  "approvals.decide",
  "activity.read",
  "exports.create",
];

// Actions only the owner may do. No role below owner and no key can.
const OWNER_ONLY: Action[] = [
  "subscribers.export",
  "settings.manage",
  "keys.manage",
  "activity.read",
  "exports.create",
];

describe("owner", () => {
  it("may do every action", () => {
    for (const action of ALL_ACTIONS) expect(decide(owner, action), action).toBe("allow");
  });
});

describe("editor", () => {
  const allowed: Action[] = [
    "drafts.write",
    "posts.edit_any",
    "posts.publish",
    "issues.send",
    "subscribers.read",
    "approvals.decide",
  ];
  it("may write, edit, publish, send, see subscribers and decide approvals", () => {
    for (const action of allowed) expect(decide(editor, action), action).toBe("allow");
  });
  it("may not do the owner-only actions", () => {
    for (const action of OWNER_ONLY) expect(decide(editor, action), action).toBe("deny");
  });
});

describe("author", () => {
  it("may write a new draft and edit an own draft", () => {
    expect(decide(author, "drafts.write", { resource: "new" })).toBe("allow");
    expect(decide(author, "drafts.write", { resource: "own" })).toBe("allow");
  });
  it("may not edit another person's draft, or any draft when the owner is not asked", () => {
    expect(decide(author, "drafts.write", { resource: "other" })).toBe("deny");
    expect(decide(author, "drafts.write")).toBe("deny");
  });
  it("may publish an own post only if the owner allows it", () => {
    expect(decide(author, "posts.publish", { resource: "own", authorsMayPublish: true })).toBe(
      "allow",
    );
    expect(decide(author, "posts.publish", { resource: "own", authorsMayPublish: false })).toBe(
      "deny",
    );
    expect(decide(author, "posts.publish", { resource: "own" })).toBe("deny");
    expect(decide(author, "posts.publish", { resource: "other", authorsMayPublish: true })).toBe(
      "deny",
    );
    expect(decide(author, "posts.publish", { resource: "new", authorsMayPublish: true })).toBe(
      "deny",
    );
  });
  it("may do nothing else", () => {
    const rest = ALL_ACTIONS.filter((a) => a !== "drafts.write" && a !== "posts.publish");
    for (const action of rest)
      expect(decide(author, action, { resource: "own", authorsMayPublish: true }), action).toBe(
        "deny",
      );
  });
});

describe("reader and system", () => {
  it("a reader may do nothing", () => {
    for (const action of ALL_ACTIONS) expect(decide(reader, action), action).toBe("deny");
  });
  it("the system actor is refused everything until a job needs a power", () => {
    for (const action of ALL_ACTIONS) expect(decide(system, action), action).toBe("deny");
  });
});

describe("agent key", () => {
  it("a key with no scopes may do nothing", () => {
    for (const action of ALL_ACTIONS) expect(decide(keyWith(), action), action).toBe("deny");
  });

  it("each scope opens only its own action", () => {
    const opens: Partial<Record<Scope, [Action, Decision]>> = {
      "drafts:write": ["drafts.write", "allow"],
      "publish:request": ["posts.publish", "needs_approval"],
      "send:request": ["issues.send", "needs_approval"],
      "subscribers:read": ["subscribers.read", "allow"],
    };
    for (const scope of ALL_SCOPES) {
      const open = opens[scope];
      for (const action of ALL_ACTIONS) {
        const expected: Decision = open && open[0] === action ? open[1] : "deny";
        expect(decide(keyWith(scope), action, { resource: "own" }), `${scope} -> ${action}`).toBe(
          expected,
        );
      }
    }
  });

  it("no scope lets a key publish or send without approval", () => {
    const all = keyWith(...ALL_SCOPES);
    expect(decide(all, "posts.publish")).toBe("needs_approval");
    expect(decide(all, "issues.send")).toBe("needs_approval");
  });

  it("even a key with every scope may not use the owner-only actions, edit any post or decide approvals", () => {
    const all = keyWith(...ALL_SCOPES);
    for (const action of [...OWNER_ONLY, "posts.edit_any", "approvals.decide"] as Action[])
      expect(decide(all, action), action).toBe("deny");
  });

  it("the author's own-post rule does not help a key", () => {
    const all = keyWith(...ALL_SCOPES);
    expect(decide(all, "posts.publish", { resource: "own", authorsMayPublish: true })).toBe(
      "needs_approval",
    );
  });
});
