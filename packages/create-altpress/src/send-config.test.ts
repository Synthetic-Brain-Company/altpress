import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { renderConfig } from "./config.ts";

const site = {
  name: "altpress-small-print",
  siteUrl: "https://example.test",
  databaseId: "11111111-2222-3333-4444-555555555555",
  kvId: "0123456789abcdef0123456789abcdef",
  bucket: "altpress-small-print",
};

const realConfig = readFileSync(
  new URL("../../../apps/worker/cloudflare.config.ts", import.meta.url),
  "utf8",
);

describe("the send classes in the config", () => {
  const text = renderConfig(site);

  it("has the lock and the send Workflow in both configs, as the Worker exports them", () => {
    for (const config of [realConfig, text]) {
      expect(config).toContain('SendLock: exports.durableObject({ storage: "sqlite" }),');
      expect(config).toMatch(/SendIssue: exports\.workflow\(/);
    }
    const entry = readFileSync(
      new URL("../../../apps/worker/src/worker.ts", import.meta.url),
      "utf8",
    );
    expect(entry).toContain('export { SendLock } from "./send-lock";');
    expect(entry).toContain('export { SendIssue } from "./send-workflow";');
  });

  it("gives each site its own send Workflow name", () => {
    expect(text).toContain('SendIssue: exports.workflow({ name: "altpress-small-print-send" })');
    expect(realConfig).toContain('SendIssue: exports.workflow({ name: "altpress-send" })');
  });
});
