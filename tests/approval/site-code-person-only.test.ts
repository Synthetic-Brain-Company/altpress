import { describe, expect, it } from "vitest";

// The site code (D-142) runs in every reader's browser, so only the Owner, and only a person, may
// read or change it. No agent, MCP tool or agent key may name it.

const files = (glob: Record<string, string>) => Object.entries(glob);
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

const NAMES = /SiteCode|site\.code|siteCode|site-code/;
const text = (glob: Record<string, string>, end: string) =>
  files(glob).find(([name]) => name.endsWith(end))?.[1] ?? "";
const callers = (glob: Record<string, string>, pattern: RegExp, skip: RegExp) =>
  files(glob)
    .filter(([file]) => !skip.test(file))
    .filter(([, source]) => pattern.test(source))
    .map(([file]) => file.split("/").pop());

const code = (source: string) =>
  source.replace(/^\s*\/\*[\s\S]*?\*\//gm, "").replace(/^\s*\/\/.*$/gm, "");

describe("the site code", () => {
  const source = text(core, "/site-code.ts");
  const logic = code(source);
  const saving = logic.slice(logic.indexOf("export async function saveSiteCode"));

  it("has files to check", () => {
    expect(files(agents).length).toBeGreaterThan(0);
    expect(files(mcp).length).toBeGreaterThan(0);
    expect(source).toContain("saveSiteCode");
  });

  it("is never named by the agents package or the MCP server", () => {
    for (const [name, file] of [...files(agents), ...files(mcp)]) {
      expect(file, name).not.toMatch(NAMES);
    }
  });

  it("is changed only by the owner's settings route", () => {
    expect(callers(worker, /saveSiteCode/, /\/site-code\.ts$/)).toEqual(["settings-routes.ts"]);
    expect(callers(core, /saveSiteCode/, /\/(site-code|index)\.ts$/)).toEqual([]);
    expect(text(worker, "/settings-routes.ts")).toContain("ownerGuard()");
  });

  it("is read for people only through the owner's guard, and by the reader pages only as pieces", () => {
    expect(callers(worker, /getSiteCode/, /\/site-code\.ts$/)).toEqual(["settings-routes.ts"]);
    expect(callers(worker, /readSiteCodeForServer/, /\/site-code\.ts$/)).toEqual([]);
  });

  it("refuses anything that is not an owner who is a person", () => {
    expect(logic).toMatch(/assertAllowed\(actor, "settings\.manage"\)/);
    expect(saving).toMatch(/actor\.type !== "user"/);
  });

  it("keeps no code in the activity log", () => {
    expect(logic).not.toMatch(/activityInsert|activityEntries/);
    expect(logic).toContain("setSetting(");
  });
});
