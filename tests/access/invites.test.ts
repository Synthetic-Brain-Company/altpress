import { describe, expect, it } from "vitest";
import { type Actor, decide, type Scope } from "../../packages/core/src/index";

// Written by hand from docs/API.md: who may send the confirm email to imported people (D-103).
// It is an email to many people who did not ask for it today, so only the owner may.

const user = (role: "owner" | "editor" | "author" | "reader"): Actor => ({
  type: "user",
  id: `usr_${role}`,
  role,
});

describe("sending confirmation emails to imported people", () => {
  it("is allowed for the owner only", () => {
    expect(decide(user("owner"), "subscribers.invite")).toBe("allow");
    for (const role of ["editor", "author", "reader"] as const) {
      expect(decide(user(role), "subscribers.invite"), role).toBe("deny");
    }
    expect(decide({ type: "system" }, "subscribers.invite")).toBe("deny");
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
    expect(decide({ type: "agent_key", id: "key_one", scopes: every }, "subscribers.invite")).toBe(
      "deny",
    );
  });
});
