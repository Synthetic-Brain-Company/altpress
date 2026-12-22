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
// The formatter may split a long line, so spaces and trailing commas are ignored.
const realConfig = readFileSync(
  new URL("../../../apps/worker/cloudflare.config.ts", import.meta.url),
  "utf8",
)
  .replace(/\s+/g, " ")
  .replace(/,\s*([)}])/g, " $1")
  .replace(/\( \{/g, "({")
  .replace(/\{ /g, "{ ")
  .replace(/ +/g, " ");
const limit = "simple: { limit: 5, period: 60 }";

describe("the sign-up limit in the config", () => {
  const text = renderConfig(site);

  it("is in the real config and in the config the setup command writes, with the same limit", () => {
    expect(realConfig).toContain(
      `SUBSCRIBE_LIMITER: bindings.rateLimit({ namespace: "1002", ${limit} })`,
    );
    expect(text).toContain(
      `SUBSCRIBE_LIMITER: bindings.rateLimit({ namespace: "${rateLimitNamespace(`${site.name}-subscribe`)}", ${limit} })`,
    );
  });

  it("counts apart from the search limit, so the two do not share counters", () => {
    expect(rateLimitNamespace(`${site.name}-subscribe`)).not.toBe(rateLimitNamespace(site.name));
  });
});
