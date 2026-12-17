import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";

describe("test runtime", () => {
  it("runs in workerd with ENV set to test", () => {
    expect(env.ENV).toBe("test");
  });

  it("has a working local D1 database", async () => {
    await env.DB.exec("CREATE TABLE IF NOT EXISTS probe (id INTEGER PRIMARY KEY, name TEXT)");
    await env.DB.prepare("INSERT INTO probe (name) VALUES (?)").bind("example").run();
    const row = await env.DB.prepare("SELECT name FROM probe").first<{ name: string }>();
    expect(row?.name).toBe("example");
  });

  it("has working local KV and R2", async () => {
    await env.KV.put("probe", "ok");
    expect(await env.KV.get("probe")).toBe("ok");
    await env.BUCKET.put("probe.txt", "ok");
    expect(await (await env.BUCKET.get("probe.txt"))?.text()).toBe("ok");
  });
});
