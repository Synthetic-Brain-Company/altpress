import { describe, expect, it } from "vitest";

// The trash for research packs is for a person (D-122). No agent and no MCP tool can see the trash
// or bring a pack back. Only the clock removes a pack for good, as the system, after 30 days.

const glob = (files: Record<string, string>) => Object.entries(files);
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
const core = import.meta.glob("../../packages/core/src/*.ts", {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;
const worker = import.meta.glob("../../apps/worker/src/*.ts", {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;

const NAMES = /listResearchTrash|restoreResearchPack|purgeResearchTrash|research-trash/;
const trash = () => glob(core).find(([name]) => name.endsWith("/research-trash.ts"))?.[1] ?? "";
const callers = (name: RegExp) =>
  [...glob(worker), ...glob(core)]
    .filter(([file]) => !file.endsWith("/research-trash.ts") && !file.endsWith("/index.ts"))
    .filter(([, text]) => name.test(text))
    .map(([file]) => file.split("/").pop());

describe("the trash for research packs", () => {
  it("has files to check", () => {
    expect(glob(agents).length).toBeGreaterThan(0);
    expect(glob(mcp).length).toBeGreaterThan(0);
    expect(trash()).toContain("restoreResearchPack");
  });

  it("is never named by the agents package or the MCP server", () => {
    for (const [name, text] of [...glob(agents), ...glob(mcp)]) {
      expect(text, name).not.toMatch(NAMES);
    }
  });

  it("is seen and restored only by the routes that a person's guard protects", () => {
    expect(callers(/listResearchTrash/)).toEqual(["research-routes.ts"]);
    expect(callers(/restoreResearchPack/)).toEqual(["research-routes.ts"]);
    const route = glob(worker).find(([file]) => file.endsWith("/research-routes.ts"))?.[1] ?? "";
    expect(route).toContain("researchGuard()");
  });

  it("refuses anything but a person to see the trash or restore a pack, in its own code", () => {
    const text = trash();
    const list = text.slice(
      text.indexOf("export async function listResearchTrash"),
      text.indexOf("export async function restoreResearchPack"),
    );
    const restore = text.slice(
      text.indexOf("export async function restoreResearchPack"),
      text.indexOf("export async function purgeResearchTrash"),
    );
    for (const body of [list, restore]) {
      expect(body).toMatch(/assertAllowed\(actor, "agents\.run"\)/);
      expect(body).toMatch(/actor\.type !== "user"/);
    }
  });

  it("is purged only by the clock, as the system", () => {
    expect(callers(/purgeResearchTrash/)).toEqual(["clock.ts"]);
    expect(trash()).toMatch(/\{ type: "system" \}/);
  });
});
