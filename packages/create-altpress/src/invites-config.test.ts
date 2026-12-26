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

describe("the confirmation emails Workflow in the config", () => {
  const text = renderConfig(site);

  it("is in both configs with one run at a time, and the Worker exports it", () => {
    for (const config of [realConfig, text]) {
      expect(config).toMatch(/SendInvites: exports\.workflow\(/);
      expect(config).toContain("concurrency: { limit: 1 }");
    }
    const entry = readFileSync(
      new URL("../../../apps/worker/src/worker.ts", import.meta.url),
      "utf8",
    );
    expect(entry).toContain('export { SendInvites } from "./invites-workflow";');
  });

  it("gives each site its own name", () => {
    expect(text).toContain('"altpress-small-print-invites"');
    expect(realConfig).toContain('name: "altpress-invites"');
  });
});
