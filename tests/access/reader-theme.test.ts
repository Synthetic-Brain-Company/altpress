import { describe, expect, it } from "vitest";
import {
  type Actor,
  AGENT_SCOPES,
  decide,
  READER_THEMES,
  type Scope,
} from "../../packages/core/src/index";
import { TOOL_NAMES } from "../../packages/mcp/src/index";

// Written by hand from the brief (D-150): only the owner chooses the reader theme (Margin or
// Concrete). It goes through `PATCH /api/v1/settings`, which needs `settings.manage`. No agent key
// and no MCP tool can change it. The HTTP side is proved in apps/worker/test/reader-theme.test.ts.

const user = (role: "owner" | "editor" | "author" | "reader"): Actor => ({
  type: "user",
  id: `usr_${role}`,
  role,
});
const keyWith = (...scopes: Scope[]): Actor => ({ type: "agent_key", id: "key_one", scopes });

describe("choosing the reader theme", () => {
  it("knows exactly two themes, so a third cannot slip in unseen", () => {
    expect([...READER_THEMES]).toEqual(["margin", "concrete"]);
  });

  it("is allowed for the owner only", () => {
    expect(decide(user("owner"), "settings.manage")).toBe("allow");
    for (const role of ["editor", "author", "reader"] as const) {
      expect(decide(user(role), "settings.manage"), role).toBe("deny");
    }
    expect(decide({ type: "system" }, "settings.manage")).toBe("deny");
  });

  it("is refused for every agent key, also one with every scope, and for each scope alone", () => {
    expect(decide(keyWith(...AGENT_SCOPES), "settings.manage")).toBe("deny");
    for (const scope of AGENT_SCOPES)
      expect(decide(keyWith(scope), "settings.manage"), scope).toBe("deny");
    expect(decide(keyWith(), "settings.manage")).toBe("deny");
  });

  it("has no MCP tool for the theme, the design or any setting", () => {
    expect([...TOOL_NAMES].filter((name) => /theme|design|setting|appearance/i.test(name))).toEqual(
      [],
    );
  });
});
