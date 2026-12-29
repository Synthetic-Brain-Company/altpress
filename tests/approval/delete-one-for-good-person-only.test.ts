import { describe, expect, it } from "vitest";

// Deleting one item from a trash list for good removes data that cannot come back (D-132). Only a
// person can do it, in the dashboard, after they are asked. No agent, no key and no MCP tool can.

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

const NAMES =
  /deleteResearchPackForGood|deleteLetterForGood|deletePostForGood|pack_removed|draft_removed|post\.removed|\/purge/;
const text = (glob: Record<string, string>, end: string) =>
  files(glob).find(([name]) => name.endsWith(end))?.[1] ?? "";
const callers = (glob: Record<string, string>, name: RegExp) =>
  files(glob)
    .filter(([file]) => !/\/(research-trash|newsletter-delete|trash|index)\.ts$/.test(file))
    .filter(([, source]) => name.test(source))
    .map(([file]) => file.split("/").pop());
const body = (source: string, name: string) =>
  source.slice(source.indexOf(`export async function ${name}`));

describe("deleting one item from a trash list for good", () => {
  it("has files to check", () => {
    expect(files(agents).length).toBeGreaterThan(0);
    expect(files(mcp).length).toBeGreaterThan(0);
    expect(text(core, "/research-trash.ts")).toContain("deleteResearchPackForGood");
    expect(text(core, "/newsletter-delete.ts")).toContain("deleteLetterForGood");
    expect(text(core, "/trash.ts")).toContain("deletePostForGood");
  });

  it("is never named by the agents package or the MCP server", () => {
    for (const [name, source] of [...files(agents), ...files(mcp)]) {
      expect(source, name).not.toMatch(NAMES);
    }
  });

  it("is called only by the routes that a person's guard protects", () => {
    expect(callers(worker, /deleteResearchPackForGood/)).toEqual(["research-routes.ts"]);
    expect(callers(worker, /deleteLetterForGood/)).toEqual(["newsletter-routes.ts"]);
    expect(callers(worker, /deletePostForGood/)).toEqual(["posts-routes.ts"]);
    for (const name of [/deleteResearchPackForGood/, /deleteLetterForGood/, /deletePostForGood/]) {
      expect(callers(core, name)).toEqual([]);
    }
    expect(text(worker, "/research-routes.ts")).toContain("researchGuard()");
    expect(text(worker, "/newsletter-routes.ts")).toContain("newsletterGuard()");
  });

  it("refuses anything that is not a person, in its own code", () => {
    const pack = body(text(core, "/research-trash.ts"), "deleteResearchPackForGood");
    const letter = body(text(core, "/newsletter-delete.ts"), "deleteLetterForGood");
    const post = body(text(core, "/trash.ts"), "deletePostForGood");
    for (const source of [pack, letter, post]) {
      expect(source.slice(0, source.indexOf("\n}\n"))).toMatch(/actor\.type !== "user"/);
    }
    expect(pack).toMatch(/assertAllowed\(actor, "agents\.run"\)/);
    expect(letter).toMatch(/assertAllowed\(actor, "agents\.run"\)/);
  });

  it("asks for the right to delete posts before it removes a post or a letter's draft post", () => {
    const letter = body(text(core, "/newsletter-delete.ts"), "deleteLetterForGood");
    const post = body(text(core, "/trash.ts"), "deletePostForGood");
    expect(letter).toMatch(/decide\(actor, "posts\.edit_any"\) !== "allow"/);
    expect(post).toMatch(/decide\(actor, "posts\.edit_any"\) !== "allow"/);
  });

  it("never removes an item that is not in the trash", () => {
    const pack = body(text(core, "/research-trash.ts"), "deleteResearchPackForGood");
    const letter = body(text(core, "/newsletter-delete.ts"), "deleteLetterForGood");
    const post = body(text(core, "/trash.ts"), "deletePostForGood");
    expect(pack).toMatch(/\$\{researchPacks\.deletedAt\} is not null/);
    expect(letter).toMatch(/isNotNull\(posts\.deletedAt\)/);
    expect(letter).toMatch(/\$\{posts\.deletedAt\} is not null/);
    expect(post).toMatch(/isNotNull\(posts\.deletedAt\)/);
    expect(post).toMatch(/\$\{posts\.deletedAt\} is not null/);
  });
});
