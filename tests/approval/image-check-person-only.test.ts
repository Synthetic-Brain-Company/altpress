import { describe, expect, it } from "vitest";

// The picture check (D-138) is advice for a person. Only a person starts it, it only reads the saved
// size of each picture, and it never asks another site or opens a file.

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

const NAMES = /checkImages|images_checked|image-check|ImageCheck/;
const text = (glob: Record<string, string>, end: string) =>
  files(glob).find(([name]) => name.endsWith(end))?.[1] ?? "";
const callers = (glob: Record<string, string>) =>
  files(glob)
    .filter(([file]) => !/\/(image-check|index)\.ts$/.test(file))
    .filter(([, source]) => /checkImages/.test(source))
    .map(([file]) => file.split("/").pop());

/** The code without comments, so a sentence about a rule is not mistaken for the rule. */
const code = (source: string) =>
  source.replace(/^\s*\/\*[\s\S]*?\*\//gm, "").replace(/^\s*\/\/.*$/gm, "");

describe("the picture check", () => {
  const source = text(core, "/image-check.ts");
  const logic = code(source);
  const checking = logic.slice(logic.indexOf("export async function checkImages"));

  it("has files to check", () => {
    expect(files(agents).length).toBeGreaterThan(0);
    expect(files(mcp).length).toBeGreaterThan(0);
    expect(source).toContain("checkImages");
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

  it("asks no other site and opens no file: it reads only the saved sizes", () => {
    expect(logic).not.toMatch(/\bfetch\b|fetcher|https?:\/\/|BUCKET|MediaStore/);
    expect(logic).toMatch(/\.from\(media\)/);
  });

  it("keeps no picture address in the activity log and writes nothing else", () => {
    const insert = checking.slice(
      checking.indexOf("activityInsert"),
      checking.indexOf("return {", checking.indexOf("activityInsert")),
    );
    expect(insert).toContain('action: "newsletter.images_checked"');
    expect(insert).not.toMatch(/\bsrc\b|picture|images\b(?!\.length)/);
    expect(logic).not.toMatch(/\.insert\(|\.update\(|\.delete\(/);
  });
});
