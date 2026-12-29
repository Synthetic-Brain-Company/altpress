import { describe, expect, it } from "vitest";

// The list of deleted letters and the restore are for a person (D-125). The Newsletter writing
// agent and the MCP server must have no way to see the trash or bring a letter back.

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

const NAMES = /restoreNewsletterDraft|listDeletedLetters|newsletter\.draft_restored/;
const source = () =>
  files(core).find(([name]) => name.endsWith("/newsletter-delete.ts"))?.[1] ?? "";
const callers = (name: RegExp) =>
  [...files(worker), ...files(core)]
    .filter(([file]) => !file.endsWith("/newsletter-delete.ts") && !file.endsWith("/index.ts"))
    .filter(([, text]) => name.test(text))
    .map(([file]) => file.split("/").pop());

describe("seeing and restoring a deleted letter", () => {
  it("has files to check", () => {
    expect(files(agents).length).toBeGreaterThan(0);
    expect(files(mcp).length).toBeGreaterThan(0);
    expect(source()).toContain("restoreNewsletterDraft");
  });

  it("is never named by the agents package or the MCP server", () => {
    for (const [name, text] of [...files(agents), ...files(mcp)]) {
      expect(text, name).not.toMatch(NAMES);
    }
  });

  it("is called only by the routes that a person's guard protects", () => {
    expect(callers(/restoreNewsletterDraft/)).toEqual(["newsletter-routes.ts"]);
    expect(callers(/listDeletedLetters/)).toEqual(["newsletter-routes.ts"]);
    const route = files(worker).find(([name]) => name.endsWith("/newsletter-routes.ts"))?.[1] ?? "";
    expect(route).toContain("newsletterGuard()");
  });

  it("refuses anything that is not a person, in its own code", () => {
    const text = source();
    const list = text.slice(
      text.indexOf("export async function listDeletedLetters"),
      text.indexOf("export async function restoreNewsletterDraft"),
    );
    const restore = text.slice(text.indexOf("export async function restoreNewsletterDraft"));
    for (const body of [list, restore]) {
      expect(body).toMatch(/assertAllowed\(actor, "agents\.run"\)/);
      expect(body).toMatch(/actor\.type !== "user"/);
    }
  });

  it("restores the post only with the usual restore, so its own permission check applies", () => {
    const text = source();
    const restore = text.slice(text.indexOf("export async function restoreNewsletterDraft"));
    expect(restore).toMatch(/await restorePost\(db, actor, row\.postId\)/);
    expect(restore).not.toMatch(/deletedAt: null/);
  });
});
