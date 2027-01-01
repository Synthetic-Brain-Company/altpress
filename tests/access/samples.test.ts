import { describe, expect, it } from "vitest";
import { type Actor, decide, type Scope } from "../../packages/core/src/index";
import { TOOL_NAMES } from "../../packages/mcp/src/index";

// Written by hand from D-151: who may remove the sample content. Removing it deletes posts, so
// only a person who may edit any post can do it: the owner and an editor. No key can, whatever
// its scopes. There is no MCP tool for it.

const user = (role: "owner" | "editor" | "author" | "reader"): Actor => ({
  type: "user",
  id: `usr_${role}`,
  role,
});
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

describe("removing the sample content", () => {
  it("is allowed for the owner and an editor", () => {
    for (const role of ["owner", "editor"] as const) {
      expect(decide(user(role), "posts.edit_any"), role).toBe("allow");
    }
  });

  it("is never allowed for an author, a reader, the system or a key with every scope", () => {
    expect(decide(user("author"), "posts.edit_any")).not.toBe("allow");
    expect(decide(user("reader"), "posts.edit_any")).not.toBe("allow");
    expect(decide({ type: "system" }, "posts.edit_any")).not.toBe("allow");
    const key: Actor = { type: "agent_key", id: "key_one", scopes: EVERY_SCOPE };
    expect(decide(key, "posts.edit_any")).not.toBe("allow");
  });

  it("has no MCP tool, and no tool can send a sample post by another road", () => {
    expect(TOOL_NAMES.filter((name) => /sample/i.test(name))).toEqual([]);
    expect(TOOL_NAMES.filter((name) => /^(remove|delete|purge|clear)/.test(name))).toEqual([]);
  });
});
