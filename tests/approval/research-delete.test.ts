import { describe, expect, it } from "vitest";

// Deleting a research pack is for a person who presses a button and confirms it (D-116). No agent
// and no MCP tool can do it (CLAUDE.md > Hard rules 2).

const agents = import.meta.glob("../../packages/agents/src/*.ts", {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;
const mcp = import.meta.glob("../../packages/mcp/src/*.ts", {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;
const core = import.meta.glob("../../packages/core/src/research-packs.ts", {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;

describe("deleting a research pack", () => {
  it("has files to check", () => {
    expect(Object.keys(agents).length).toBeGreaterThan(0);
    expect(Object.keys(mcp).length).toBeGreaterThan(0);
  });

  it("is never called by the agents package or an MCP tool", () => {
    for (const [name, text] of [...Object.entries(agents), ...Object.entries(mcp)]) {
      expect(text, name).not.toMatch(/deleteResearchPack|research\.pack_deleted/);
    }
  });

  it("refuses anyone but a person in the service layer", () => {
    const text = Object.values(core)[0] ?? "";
    const body = text.slice(text.indexOf("export async function deleteResearchPack"));
    expect(body).toMatch(/actor\.type !== "user"/);
  });
});
