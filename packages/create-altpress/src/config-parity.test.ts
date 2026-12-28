import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { rateLimitNamespace, renderConfig } from "./config.ts";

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

/** The names of the keys inside `exports: { ... }`. */
function exportNames(text: string): string[] {
  const block = /exports: \{([\s\S]*?)\n {4}\},/.exec(text)?.[1] ?? "";
  return [...block.matchAll(/^\s{6}(\w+):/gm)].map((m) => m[1] as string).sort();
}

describe("the config the setup command writes", () => {
  const text = renderConfig(site);

  it("exports the same classes as the real config", () => {
    expect(exportNames(text)).toEqual(exportNames(realConfig));
    expect(exportNames(text)).toContain("PublishWorkflow");
  });

  it("gives each site its own Workflow name", () => {
    expect(text).toContain('exports.workflow({ name: "altpress-small-print-publish" })');
  });

  it("has the same 5-minute clock as the real config", () => {
    const line = 'triggers: [triggers.scheduled({ schedule: "*/5 * * * *" })]';
    expect(realConfig).toContain(line);
    expect(text).toContain(line);
    expect(text).toContain(
      'import { bindings, defineConfig, exports, triggers } from "cf/config";',
    );
  });

  it("has the same Images binding as the real config", () => {
    const line = "IMAGES: bindings.images(),";
    expect(realConfig).toContain(line);
    expect(text).toContain(line);
  });

  it("has the same Workers AI binding as the real config", () => {
    const line = "AI: bindings.ai(),";
    expect(realConfig).toContain(line);
    expect(text).toContain(line);
  });

  it("has the same search limit as the real config, with its own counters", () => {
    const limit = "simple: { limit: 20, period: 60 }";
    expect(realConfig).toContain(
      `SEARCH_LIMITER: bindings.rateLimit({ namespace: "1001", ${limit} })`,
    );
    expect(text).toContain(`${limit} })`);
    expect(text).toContain(
      `SEARCH_LIMITER: bindings.rateLimit({ namespace: "${rateLimitNamespace(site.name)}"`,
    );
  });

  it("keeps the clock inside the worker block", () => {
    expect(text.indexOf("triggers: [")).toBeGreaterThan(text.indexOf("worker: {"));
    expect(text.indexOf("triggers: [")).toBeLessThan(text.indexOf("env: {"));
  });
});

describe("the rate limit number of a site", () => {
  it("is a whole number the same site name always gets", () => {
    expect(rateLimitNamespace("altpress-a")).toBe(rateLimitNamespace("altpress-a"));
    expect(rateLimitNamespace("altpress-a")).toMatch(/^[1-9][0-9]{3,9}$/);
  });

  it("is different for different sites", () => {
    const names = ["altpress-a", "altpress-b", "altpress-small-print", "altpress-site"];
    expect(new Set(names.map(rateLimitNamespace)).size).toBe(names.length);
  });

  it("is at least 1000 and fits in a 32-bit number", () => {
    for (const name of ["a", "altpress-x", "altpress-".repeat(5), "ü"]) {
      const n = Number(rateLimitNamespace(name));
      expect(n).toBeGreaterThanOrEqual(1000);
      expect(n).toBeLessThan(2 ** 31);
    }
  });
});
