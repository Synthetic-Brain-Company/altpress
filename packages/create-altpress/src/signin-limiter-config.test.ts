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
const flat = (text: string) =>
  text
    .replace(/\s+/g, " ")
    .replace(/,\s*([)}])/g, " $1")
    .replace(/\( \{/g, "({")
    .replace(/\{ /g, "{ ")
    .replace(/ +/g, " ");
const realConfig = flat(
  readFileSync(new URL("../../../apps/worker/cloudflare.config.ts", import.meta.url), "utf8"),
);

describe("the sign-in email limit in the config (D-147)", () => {
  const text = flat(renderConfig(site));

  it("is in the config the setup command writes, with 3 a minute", () => {
    expect(text).toContain(
      `SIGNIN_LIMITER: bindings.rateLimit({ namespace: "${rateLimitNamespace(`${site.name}-signin`)}", simple: { limit: 3, period: 60 } })`,
    );
  });

  it("is in the real config with the same limit, and a higher one only for the browser tests", () => {
    expect(realConfig).toContain(
      'SIGNIN_LIMITER: bindings.rateLimit({ namespace: "1003", simple: { limit: e2e ? 1000 : 3, period: 60 } })',
    );
  });

  it("counts apart from the search and sign-up limits", () => {
    const own = rateLimitNamespace(`${site.name}-signin`);
    expect(own).not.toBe(rateLimitNamespace(site.name));
    expect(own).not.toBe(rateLimitNamespace(`${site.name}-subscribe`));
  });
});
