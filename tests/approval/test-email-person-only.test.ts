import { describe, expect, it } from "vitest";

// A test email goes only to the signed-in person's own address (D-083, D-136). It needs no approval
// because it never leaves the writer. So no agent, no key and no MCP tool may send one, and the
// address may never come from the request.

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

const NAMES = /sendTestEmail|issue\.test_sent|issues\/test|TestEmailJob/;
const text = (files: Record<string, string>, end: string) =>
  glob(files).find(([name]) => name.endsWith(end))?.[1] ?? "";
const callers = (files: Record<string, string>) =>
  glob(files)
    .filter(([file]) => !/\/(issue-test|index)\.ts$/.test(file))
    .filter(([, source]) => /sendTestEmail/.test(source))
    .map(([file]) => file.split("/").pop());

describe("the test email", () => {
  const source = text(core, "/issue-test.ts");
  const start = source.slice(source.indexOf("export async function sendTestEmail"));
  const body = start.slice(0, start.indexOf("\n}\n"));

  it("has files to check", () => {
    expect(glob(agents).length).toBeGreaterThan(0);
    expect(glob(mcp).length).toBeGreaterThan(0);
    expect(source).toContain("sendTestEmail");
  });

  it("is never named by the agents package or the MCP server", () => {
    for (const [name, file] of [...glob(agents), ...glob(mcp)]) {
      expect(file, name).not.toMatch(NAMES);
    }
  });

  it("is called only by the issues routes", () => {
    expect(callers(worker)).toEqual(["issues-routes.ts"]);
    expect(callers(core)).toEqual([]);
  });

  it("refuses anything that is not a person who may send", () => {
    expect(body).toMatch(/assertAllowed\(actor, "issues\.send"\)/);
    expect(body).toMatch(/actor\.type !== "user"/);
  });

  it("takes the address from the signed-in person's account, never from the request", () => {
    expect(body).toMatch(/\.where\(eq\(user\.id, actor\.id\)\)/);
    expect(body).toMatch(/to: person\.email/);
    expect(body).not.toMatch(/\bto:\s*(input|params|body|job)\b/);
    const routes = text(worker, "/issues-routes.ts");
    const route = routes.slice(routes.indexOf('app.post("/test"'));
    expect(route.slice(0, route.indexOf("\n  });"))).not.toMatch(
      /parsed\.data\.(to|email|address)/,
    );
  });

  it("limits how many a person can send in an hour", () => {
    expect(body).toMatch(/assertUnderTestLimit\(db, actor\.id\)/);
  });
});
