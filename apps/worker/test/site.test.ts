import { env } from "cloudflare:test";
import { createDb, settings } from "@altpress/db";
import { beforeEach, describe, expect, it } from "vitest";
import { siteInfo } from "../src/site";
import { resetDatabase } from "./migrate";

describe("siteInfo", () => {
  beforeEach(resetDatabase);

  it("uses the AltPress name until the owner sets one", async () => {
    const info = await siteInfo({ DB: env.DB, SITE_URL: "https://example.test" });
    expect(info).toEqual({ siteName: "AltPress", domain: "example.test" });
  });

  it("uses the site.name setting", async () => {
    await createDb(env.DB)
      .insert(settings)
      .values({ key: "site.name", value: JSON.stringify("Small Print") });
    const info = await siteInfo({ DB: env.DB, SITE_URL: "https://example.test" });
    expect(info.siteName).toBe("Small Print");
  });

  it("ignores a name that is not text", async () => {
    await createDb(env.DB)
      .insert(settings)
      .values({ key: "site.name", value: JSON.stringify({ evil: true }) });
    const info = await siteInfo({ DB: env.DB, SITE_URL: "https://example.test" });
    expect(info.siteName).toBe("AltPress");
  });

  it("still answers when the database has no tables yet", async () => {
    await env.DB.prepare('DROP TABLE IF EXISTS "settings"').run();
    const info = await siteInfo({ DB: env.DB, SITE_URL: "https://example.test" });
    expect(info.siteName).toBe("AltPress");
  });

  it("gives an empty domain when SITE_URL is not a web address", async () => {
    const info = await siteInfo({ DB: env.DB, SITE_URL: "not a url" });
    expect(info.domain).toBe("");
  });
});
