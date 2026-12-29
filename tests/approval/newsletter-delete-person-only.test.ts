import { describe, expect, it } from "vitest";

// Deleting a letter is for a person (D-121). The Newsletter writing agent must have no way to do it.
// The delete lives in its own file, apart from the file the agent uses (see newsletter-no-send.test.ts).

const files = (glob: Record<string, string>) => Object.entries(glob);
const agents = import.meta.glob("../../packages/agents/src/*.ts", {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;
const core = import.meta.glob("../../packages/core/src/*.ts", {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;
const mcp = import.meta.glob("../../packages/mcp/src/*.ts", {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;
const worker = import.meta.glob("../../apps/worker/src/*.ts", {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;

describe("deleting a letter", () => {
  it("has files to check", () => {
    expect(files(agents).length).toBeGreaterThan(0);
    expect(files(mcp).length).toBeGreaterThan(0);
    const del = files(core).find(([name]) => name.endsWith("/newsletter-delete.ts"));
    expect(del?.[1]).toContain("deleteNewsletterDraft");
  });

  it("is never named by the agents package or the MCP server", () => {
    for (const [name, text] of [...files(agents), ...files(mcp)]) {
      expect(text, name).not.toMatch(/deleteNewsletterDraft|newsletter-delete/);
    }
  });

  it("is called only by the route that a person's guard protects", () => {
    const callers = [...files(worker), ...files(core)]
      .filter(([name]) => !name.endsWith("/newsletter-delete.ts") && !name.endsWith("/index.ts"))
      .filter(([, text]) => /deleteNewsletterDraft/.test(text))
      .map(([name]) => name.split("/").pop());
    expect(callers).toEqual(["newsletter-routes.ts"]);
    const route = files(worker).find(([name]) => name.endsWith("/newsletter-routes.ts"))?.[1] ?? "";
    expect(route).toContain("newsletterGuard()");
  });

  it("refuses anything that is not a person, in its own code", () => {
    const text = files(core).find(([name]) => name.endsWith("/newsletter-delete.ts"))?.[1] ?? "";
    expect(text).toMatch(/assertAllowed\(actor, "agents\.run"\)/);
    expect(text).toMatch(/actor\.type !== "user"/);
  });

  it("moves the post to the trash with the usual delete, and never deletes it for good", () => {
    const text = files(core).find(([name]) => name.endsWith("/newsletter-delete.ts"))?.[1] ?? "";
    expect(text).toMatch(/await deletePost\(db, actor, row\.postId\)/);
    expect(text).not.toMatch(/db\.delete\(posts\)/);
  });
});
