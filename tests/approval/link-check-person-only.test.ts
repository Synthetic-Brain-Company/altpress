import { describe, expect, it } from "vitest";

// The link check asks other sites from our server (D-137). So only a person starts it, it only
// reads, and nothing a site sends back can be read as text or acted on.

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

const NAMES = /checkLinks|links_checked|link-check|LinkCheck/;
const text = (glob: Record<string, string>, end: string) =>
  files(glob).find(([name]) => name.endsWith(end))?.[1] ?? "";
const callers = (glob: Record<string, string>) =>
  files(glob)
    .filter(([file]) => !/\/(link-check|index)\.ts$/.test(file))
    .filter(([, source]) => /checkLinks/.test(source))
    .map(([file]) => file.split("/").pop());

/** The code without comments, so a sentence about a rule is not mistaken for the rule. */
const code = (source: string) =>
  source.replace(/^\s*\/\*[\s\S]*?\*\//gm, "").replace(/^\s*\/\/.*$/gm, "");

describe("the link check", () => {
  const source = text(core, "/link-check.ts");
  const logic = code(source);
  const checking = logic.slice(logic.indexOf("export async function checkLinks"));

  it("has files to check", () => {
    expect(files(agents).length).toBeGreaterThan(0);
    expect(files(mcp).length).toBeGreaterThan(0);
    expect(source).toContain("checkLinks");
  });

  it("is never named by the agents package or the MCP server", () => {
    for (const [name, file] of [...files(agents), ...files(mcp)]) {
      expect(file, name).not.toMatch(NAMES);
    }
  });

  it("is called only by the newsletter routes, behind the person's guard", () => {
    expect(callers(worker)).toEqual(["newsletter-routes.ts"]);
    expect(callers(core)).toEqual([]);
    expect(text(worker, "/newsletter-routes.ts")).toContain("newsletterGuard()");
  });

  it("refuses anything that is not a person", () => {
    expect(checking).toMatch(/assertAllowed\(actor, "agents\.run"\)/);
    expect(checking).toMatch(/actor\.type !== "user"/);
  });

  it("never reads what a site sends back, only its code and where it points", () => {
    expect(logic).not.toMatch(/\.(text|json|arrayBuffer|blob|formData)\(\)/);
    expect(logic).toMatch(/body\s*\?\.cancel\(\)/);
  });

  it("sends no cookie, key or login, and follows redirects only by hand", () => {
    const start = logic.indexOf("headers: {");
    const headers = logic.slice(start, logic.indexOf("signal:", start));
    expect(headers).not.toMatch(/cookie|authorization|bearer|api-key|x-api/i);
    expect(logic).toMatch(/redirect: "manual"/);
  });

  it("checks every address before it opens it, and every stop of a redirect", () => {
    expect(logic).toMatch(/const why = refusal\(url\);[\s\S]*?return probe\(/);
    expect(logic).toMatch(/refusal\(next\) !== null/);
  });

  it("looks up the site's own links in the database and does not fetch them", () => {
    expect(logic).toMatch(/url\.origin === deps\.origin\) return ownSite\(/);
    const own = logic.slice(
      logic.indexOf("async function ownSite"),
      logic.indexOf("async function checkOne"),
    );
    expect(own).not.toMatch(/fetcher|fetch\(/);
  });

  it("keeps no address in the activity log or anywhere else", () => {
    const insert = checking.slice(
      checking.indexOf("activityInsert"),
      checking.indexOf("return {", checking.indexOf("activityInsert")),
    );
    expect(insert).toContain('action: "newsletter.links_checked"');
    expect(insert).not.toMatch(/\burl|raw|links\b(?!\.length)/);
    expect(logic).not.toMatch(/\.insert\(|\.update\(|\.delete\(/);
  });
});
