import { describe, expect, it } from "vitest";

// The Newsletter writing agent only writes a draft post (CLAUDE.md > Hard rules 2, D-117). It never
// sends or publishes, never holds a key, and never reads the web. The post it makes is marked as
// agent work, and only its own code can set that mark.

const read = (glob: Record<string, string>) => Object.values(glob)[0] ?? "";
const agent = import.meta.glob("../../packages/agents/src/newsletter.ts", {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;
const route = import.meta.glob("../../apps/worker/src/newsletter-routes.ts", {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;
const core = import.meta.glob("../../packages/core/src/newsletter-drafts.ts", {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;
const everyWorker = import.meta.glob("../../apps/worker/src/*.ts", {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;
const everyCore = import.meta.glob("../../packages/core/src/*.ts", {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;

describe("the Newsletter writing agent", () => {
  it("has files to check", () => {
    expect(read(agent)).toContain("runNewsletter");
    expect(read(route)).toContain("newsletterRoutes");
    expect(read(core)).toContain("saveNewsletterDraft");
  });

  it("has no tool that publishes, sends, approves or deletes, and no key or web call", () => {
    for (const text of [read(agent), read(core)]) {
      expect(text).not.toMatch(
        /\b(publishPost|sendIssue|deletePost|trashPost|decideApproval|updatePost|gate)\b/,
      );
      expect(text).not.toMatch(
        /@altpress\/email|@altpress\/crypto|resend|MASTER_KEY|loadSearchKey/i,
      );
      expect(text).not.toMatch(/\bfetch\(/);
    }
  });

  it("only writes a draft: the post it makes is a draft, never live or sent", () => {
    const text = read(core);
    expect(text).toContain("createDraft(");
    expect(text).not.toMatch(/status:\s*"(published|scheduled)"|delivery:/);
  });

  it("lets no route set the agent mark, and nothing but the agent's save sets it", () => {
    for (const [name, text] of Object.entries(everyWorker)) {
      expect(text, name).not.toMatch(/madeByAgent/);
    }
    const setters = Object.entries(everyCore)
      .filter(([, text]) => /madeByAgent:\s*"newsletter"/.test(text))
      .map(([name]) => name.split("/").pop());
    expect(setters).toEqual(["newsletter-drafts.ts"]);
  });

  it("is started only by a signed-in person, never by a key", () => {
    expect(read(route)).toContain("newsletterGuard()");
    expect(read(core)).toMatch(/actor\.type !== "user"/);
  });
});
