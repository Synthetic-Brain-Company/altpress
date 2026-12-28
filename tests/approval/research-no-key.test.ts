import { describe, expect, it } from "vitest";

// The Research agent reads the open web, so it has no tool that publishes, sends or deletes, and it
// never holds the search key (CLAUDE.md > Hard rules 2 and 3, D-113). The key is decrypted in the
// Worker route and handed to the search client. The agent package must never read it itself.

const all = import.meta.glob("../../packages/agents/src/*.ts", {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;
const files = Object.entries(all).filter(([name]) => !name.endsWith(".test.ts"));

const route = import.meta.glob("../../apps/worker/src/research-routes.ts", {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;

describe("the Research agent", () => {
  it("has source files to check", () => {
    const names = files.map(([name]) => name.split("/").pop());
    expect(names).toContain("research.ts");
    expect(names).toContain("search.ts");
  });

  it("never loads the saved key, a secret or a key ring itself", () => {
    for (const [name, text] of files) {
      expect(text, name).not.toMatch(
        /loadSearchKey|SEARCH_KEY_SECRET|saveSearchKey|getSearchKeyStatus|removeSearchKey|saveSecret|deleteSecret|createKeyRing/,
      );
    }
  });

  it("is given only a search client and a model, never a key, when the route starts it", () => {
    const text = Object.values(route)[0] ?? "";
    expect(text).toContain("runResearch(");
    // The key goes to the search client and nowhere else.
    const calls = text.match(/runResearch\([\s\S]*?\{ question/)?.[0] ?? "";
    expect(calls).not.toMatch(/apiKey\s*[,}]/);
  });

  it("has no route that lets an agent key start it, and none that publishes or sends", () => {
    const text = Object.values(route)[0] ?? "";
    expect(text).toContain("researchGuard()");
    expect(text).not.toMatch(/publishPost|sendIssue|deletePost|trashPost|decideApproval|resend/i);
  });
});
