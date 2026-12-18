import { describe, expect, it } from "vitest";
import { type Actor, decide, type Scope } from "../../packages/core/src/index";

// Written by hand from docs/API.md: who may upload a picture (`POST /api/v1/media`).
// Staff may. A key may only with `media:write`. Readers and the system may not.

const user = (role: "owner" | "editor" | "author" | "reader"): Actor => ({
  type: "user",
  id: `usr_${role}`,
  role,
});
const keyWith = (...scopes: Scope[]): Actor => ({ type: "agent_key", id: "key_one", scopes });

describe("uploading a picture", () => {
  it("is allowed for the owner, an editor and an author", () => {
    for (const role of ["owner", "editor", "author"] as const) {
      expect(decide(user(role), "media.upload"), role).toBe("allow");
    }
  });

  it("is refused for a reader and for the system", () => {
    expect(decide(user("reader"), "media.upload")).toBe("deny");
    expect(decide({ type: "system" }, "media.upload")).toBe("deny");
  });

  it("is allowed for a key with media:write, straight away, and for no other key", () => {
    expect(decide(keyWith("media:write"), "media.upload")).toBe("allow");
    const others: Scope[] = [
      "posts:read",
      "drafts:write",
      "publish:request",
      "send:request",
      "subscribers:count",
      "subscribers:read",
      "stats:read",
      "approvals:read",
    ];
    for (const scope of others) expect(decide(keyWith(scope), "media.upload"), scope).toBe("deny");
    expect(decide(keyWith(), "media.upload")).toBe("deny");
  });
});
