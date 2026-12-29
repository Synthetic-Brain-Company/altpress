import { describe, expect, it } from "vitest";

// Emptying the posts trash removes posts for good (D-130). Only an Owner or Editor can do it, in
// the dashboard, after they are asked. No agent, no key and no MCP tool can.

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

const NAMES = /\bemptyTrash\b|post\.emptied|trash\/empty/;
const text = (glob: Record<string, string>, end: string) =>
  files(glob).find(([name]) => name.endsWith(end))?.[1] ?? "";
const callers = (glob: Record<string, string>, name: RegExp) =>
  files(glob)
    .filter(([file]) => !/\/(trash|index)\.ts$/.test(file))
    .filter(([, source]) => name.test(source))
    .map(([file]) => file.split("/").pop());

describe("emptying the posts trash", () => {
  it("has files to check", () => {
    expect(files(agents).length).toBeGreaterThan(0);
    expect(files(mcp).length).toBeGreaterThan(0);
    expect(text(core, "/trash.ts")).toContain("export async function emptyTrash");
  });

  it("is never named by the agents package or the MCP server", () => {
    for (const [name, source] of [...files(agents), ...files(mcp)]) {
      expect(source, name).not.toMatch(NAMES);
    }
  });

  it("is called only by the posts route", () => {
    expect(callers(worker, /\bemptyTrash\b/)).toEqual(["posts-routes.ts"]);
    expect(callers(core, /\bemptyTrash\b/)).toEqual([]);
  });

  it("refuses anything that is not an Owner or an Editor, in its own code", () => {
    const source = text(core, "/trash.ts");
    const body = source.slice(source.indexOf("export async function emptyTrash"));
    expect(body).toMatch(/actor\.type !== "user"/);
    expect(body).toMatch(/decide\(actor, "posts\.edit_any"\) !== "allow"/);
  });

  it("only removes posts that are in the trash", () => {
    const source = text(core, "/trash.ts");
    const body = source.slice(source.indexOf("export async function emptyTrash"));
    expect(body).toMatch(/\.where\(isNotNull\(posts\.deletedAt\)\)/);
    expect(body).toMatch(/\$\{posts\.deletedAt\} is not null/);
  });
});
