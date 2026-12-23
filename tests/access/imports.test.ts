import { describe, expect, it } from "vitest";
import { type Actor, decide, type Scope } from "../../packages/core/src/index";

// Written by hand from docs/API.md: who may import posts from another site. Only the owner.
// An import is a bulk write that fetches from the web, so no key and no editor may start one.

const user = (role: "owner" | "editor" | "author" | "reader"): Actor => ({
  type: "user",
  id: `usr_${role}`,
  role,
});
const keyWith = (...scopes: Scope[]): Actor => ({ type: "agent_key", id: "key_one", scopes });

describe("importing posts", () => {
  it("is allowed for the owner only", () => {
    expect(decide(user("owner"), "imports.create")).toBe("allow");
    for (const role of ["editor", "author", "reader"] as const) {
      expect(decide(user(role), "imports.create"), role).toBe("deny");
    }
    expect(decide({ type: "system" }, "imports.create")).toBe("deny");
  });

  it("is refused for every key, whatever its scopes", () => {
    const every: Scope[] = [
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
    expect(decide(keyWith(...every), "imports.create")).toBe("deny");
  });
});
