import { describe, expect, it } from "vitest";

// The helper agents may only draft (CLAUDE.md > Hard rules 2). The agent package is the place their
// tools will live, so it must never reach for anything that publishes, sends, deletes or talks to
// Resend. This reads the source files, so a later change that adds such a call fails here.

const all = import.meta.glob("../../packages/agents/src/*.ts", {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;
const files = Object.entries(all).filter(([name]) => !name.endsWith(".test.ts"));

const FORBIDDEN = [
  /\bpublishPost\b/,
  /\bsendIssue\b/,
  /\bdeletePost\b/,
  /\btrashPost\b/,
  /\bdecideApproval\b/,
  /\bapprove[A-Z]\w*/,
  /\bupdatePost\b/,
  /@altpress\/email/,
  /resend/i,
  /api\.resend\.com/,
];

describe("the helper agent package", () => {
  it("has source files to check", () => {
    const names = files.map(([name]) => name.split("/").pop());
    expect(names).toContain("models.ts");
    expect(names).toContain("run-model.ts");
  });

  it("never publishes, sends, deletes, approves or calls Resend", () => {
    for (const [name, text] of files) {
      for (const pattern of FORBIDDEN) {
        expect(pattern.test(text), `${name} must not match ${pattern}`).toBe(false);
      }
    }
  });

  it("imports no key or secret helper, so a model can never be handed a key", () => {
    for (const [name, text] of files) {
      expect(text, name).not.toMatch(/@altpress\/crypto|useSecret|MASTER_KEY|FINGERPRINT_KEY/);
    }
  });
});
