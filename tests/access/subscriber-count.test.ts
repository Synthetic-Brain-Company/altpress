import { describe, expect, it } from "vitest";
import { type Actor, decide, type Scope } from "../../packages/core/src/index";

// Written by hand from docs/API.md: who may count the subscribers by status (the MCP tool
// `list_subscribers_count`). Owner and editor may. A key may only with `subscribers:count`.

const user = (role: "owner" | "editor" | "author" | "reader"): Actor => ({
  type: "user",
  id: `usr_${role}`,
  role,
});
const keyWith = (...scopes: Scope[]): Actor => ({ type: "agent_key", id: "key_one", scopes });

describe("counting subscribers", () => {
  it("is allowed for the owner and an editor", () => {
    for (const role of ["owner", "editor"] as const) {
      expect(decide(user(role), "subscribers.count"), role).toBe("allow");
    }
  });

  it("is refused for an author, a reader and the system", () => {
    expect(decide(user("author"), "subscribers.count")).toBe("deny");
    expect(decide(user("reader"), "subscribers.count")).toBe("deny");
    expect(decide({ type: "system" }, "subscribers.count")).toBe("deny");
  });

  it("is allowed for a key with subscribers:count, straight away, and for no other key", () => {
    expect(decide(keyWith("subscribers:count"), "subscribers.count")).toBe("allow");
    const others: Scope[] = [
      "posts:read",
      "drafts:write",
      "media:write",
      "publish:request",
      "send:request",
      "subscribers:read",
      "stats:read",
      "approvals:read",
    ];
    for (const scope of others) {
      expect(decide(keyWith(scope), "subscribers.count"), scope).toBe("deny");
    }
    expect(decide(keyWith(), "subscribers.count")).toBe("deny");
  });

  it("does not open the list or the export to a key that can only count", () => {
    const counter = keyWith("subscribers:count");
    for (const action of [
      "subscribers.read",
      "subscribers.export",
      "subscribers.erase",
      "subscribers.invite",
    ] as const) {
      expect(decide(counter, action), action).toBe("deny");
    }
  });
});
