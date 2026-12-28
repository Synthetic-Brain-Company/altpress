import { describe, expect, it } from "vitest";
import { type Actor, decide, type Scope } from "../../packages/core/src/index";

// Written by hand from docs/API.md and D-111: who may start a helper agent, and who may change
// its pause switches and caps. A person starts an agent (owner and editor). Only the owner
// changes the controls. No key can do either, whatever its scopes.

const user = (role: "owner" | "editor" | "author" | "reader"): Actor => ({
  type: "user",
  id: `usr_${role}`,
  role,
});
const keyWith = (...scopes: Scope[]): Actor => ({ type: "agent_key", id: "key_one", scopes });
const EVERY_SCOPE: Scope[] = [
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

describe("starting a helper agent", () => {
  it("is allowed for the owner and an editor", () => {
    for (const role of ["owner", "editor"] as const) {
      expect(decide(user(role), "agents.run"), role).toBe("allow");
    }
  });

  it("is refused for an author, a reader and the system", () => {
    expect(decide(user("author"), "agents.run")).toBe("deny");
    expect(decide(user("reader"), "agents.run")).toBe("deny");
    expect(decide({ type: "system" }, "agents.run")).toBe("deny");
  });

  it("is refused for every key, also one with every scope", () => {
    for (const scope of EVERY_SCOPE) {
      expect(decide(keyWith(scope), "agents.run"), scope).toBe("deny");
    }
    expect(decide(keyWith(...EVERY_SCOPE), "agents.run")).toBe("deny");
    expect(decide(keyWith(), "agents.run")).toBe("deny");
  });
});

describe("changing the controls of the helper agents", () => {
  it("is for the owner only", () => {
    expect(decide(user("owner"), "settings.manage")).toBe("allow");
    for (const role of ["editor", "author", "reader"] as const) {
      expect(decide(user(role), "settings.manage"), role).toBe("deny");
    }
    expect(decide({ type: "system" }, "settings.manage")).toBe("deny");
  });

  it("is refused for every key, also one with every scope", () => {
    expect(decide(keyWith(...EVERY_SCOPE), "settings.manage")).toBe("deny");
  });
});
