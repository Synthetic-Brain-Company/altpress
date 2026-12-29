import { describe, expect, it } from "vitest";

// Emptying the trash removes data for good (D-129). Only a person can do it, in the dashboard,
// after they are asked. The Research agent, the Newsletter writing agent and the MCP server must
// have no way to do it.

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

const NAMES = /emptyResearchTrash|emptyLetterTrash|pack_emptied|draft_emptied|trash\/empty/;
const text = (glob: Record<string, string>, end: string) =>
  files(glob).find(([name]) => name.endsWith(end))?.[1] ?? "";
const callers = (name: RegExp) =>
  [...files(worker), ...files(core)]
    .filter(([file]) => !/\/(research-trash|newsletter-delete|index)\.ts$/.test(file))
    .filter(([, source]) => name.test(source))
    .map(([file]) => file.split("/").pop());

describe("emptying the trash", () => {
  it("has files to check", () => {
    expect(files(agents).length).toBeGreaterThan(0);
    expect(files(mcp).length).toBeGreaterThan(0);
    expect(text(core, "/research-trash.ts")).toContain("emptyResearchTrash");
    expect(text(core, "/newsletter-delete.ts")).toContain("emptyLetterTrash");
  });

  it("is never named by the agents package or the MCP server", () => {
    for (const [name, source] of [...files(agents), ...files(mcp)]) {
      expect(source, name).not.toMatch(NAMES);
    }
  });

  it("is called only by the routes that a person's guard protects", () => {
    expect(callers(/emptyResearchTrash/)).toEqual(["research-routes.ts"]);
    expect(callers(/emptyLetterTrash/)).toEqual(["newsletter-routes.ts"]);
    expect(text(worker, "/research-routes.ts")).toContain("researchGuard()");
    expect(text(worker, "/newsletter-routes.ts")).toContain("newsletterGuard()");
  });

  it("refuses anything that is not a person, in its own code", () => {
    const research = text(core, "/research-trash.ts");
    const pack = research.slice(research.indexOf("export async function emptyResearchTrash"));
    const letters = text(core, "/newsletter-delete.ts");
    const letter = letters.slice(letters.indexOf("export async function emptyLetterTrash"));
    for (const body of [pack, letter]) {
      expect(body).toMatch(/assertAllowed\(actor, "agents\.run"\)/);
      expect(body).toMatch(/actor\.type !== "user"/);
    }
  });

  it("asks for the right to delete posts before it removes a letter's draft post", () => {
    const letters = text(core, "/newsletter-delete.ts");
    const letter = letters.slice(letters.indexOf("export async function emptyLetterTrash"));
    expect(letter).toMatch(/decide\(actor, "posts\.edit_any"\) !== "allow"/);
  });

  it("never removes a pack or a post that is not in the trash", () => {
    const research = text(core, "/research-trash.ts");
    const pack = research.slice(research.indexOf("export async function emptyResearchTrash"));
    const letters = text(core, "/newsletter-delete.ts");
    const letter = letters.slice(letters.indexOf("export async function emptyLetterTrash"));
    expect(pack).toMatch(/\.where\(isNotNull\(researchPacks\.deletedAt\)\)/);
    expect(pack).toMatch(/\$\{researchPacks\.deletedAt\} is not null/);
    expect(letter).toMatch(/isNotNull\(posts\.deletedAt\)/);
    expect(letter).toMatch(/\$\{posts\.deletedAt\} is not null/);
  });
});
