import { env } from "cloudflare:test";
import { createDb, settings } from "@altpress/db";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { READER_HEADERS } from "../src/reader";
import { resetDatabase } from "./migrate";

// The sign-up steps and the email choices are small pages. They wear the site theme (D-149).
const testEnv = {
  ...env,
  ENV: "test",
  SITE_URL: "https://news.example.test",
  FINGERPRINT_KEY: btoa("a-made-up-key-for-this-test-only-1234"),
} as unknown as Env;
const app = createApp();

beforeEach(async () => {
  await resetDatabase();
  await createDb(env.DB)
    .insert(settings)
    .values({ key: "site.name", value: JSON.stringify("Small <Print>") });
});

describe("the small pages in the Margin theme", () => {
  it("draws the email choices page with the theme's CSS, header, footer and the site name", async () => {
    const res = await app.request("/preferences", {}, testEnv);
    const html = await res.text();
    expect(res.status).toBe(200);
    expect(html).toContain("<title>Your email choices</title>");
    expect(html).toContain('<meta name="robots" content="noindex">');
    expect(html).toContain("<style>@font-face");
    expect(html).toContain('<header class="site">');
    expect(html).toContain('<footer class="site">');
    expect(html).toContain("Small &#60;Print&#62;");
    expect(html).not.toContain("Small <Print>");
    expect(html).toContain('<h1 class="title">Your email choices</h1>');
    expect(html).toContain('<form method="post" action="/preferences">');
    expect(html).toContain("Back to the home page");
  });

  it("keeps the status, drops the helper header, and sends no script", async () => {
    const res = await app.request("/preferences/not-a-real-token", {}, testEnv);
    expect(res.status).toBe(404);
    expect(res.headers.get("x-altpress-plain-title")).toBeNull();
    expect(res.headers.get("content-type")).toContain("text/html");
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.text()).not.toMatch(/<script/);
  });

  it("lets the page load the theme's fonts from the site, and nothing else", async () => {
    const res = await app.request("/preferences", {}, testEnv);
    const policy = res.headers.get("content-security-policy") ?? "";
    expect(policy).toContain("font-src 'self'");
    expect(policy).toContain("default-src 'none'");
    expect(policy).not.toMatch(/script-src/);
    expect(policy).not.toMatch(/https?:/);
  });

  it("gives the sign-up answer page the same look and the same words", async () => {
    const res = await app.request(
      "/subscribe",
      {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ email: "reader@example.test", website: "bot" }),
      },
      testEnv,
    );
    const html = await res.text();
    expect(res.status).toBe(200);
    expect(html).toContain('<h1 class="title">Check your email</h1>');
    expect(html).toContain("If this address can join, we sent a link to it.");
    expect(html).toContain('<header class="site">');
  });

  it("leaves a JSON answer and the API alone", async () => {
    const health = await app.request("/api/v1/health", {}, testEnv);
    expect(await health.json()).toEqual({ ok: true });
    const json = await app.request(
      "/subscribe",
      {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify({ email: "reader@example.test", website: "bot" }),
      },
      testEnv,
    );
    expect(await json.json()).toEqual({ ok: true });
  });

  it("works before the site has any settings", async () => {
    await createDb(env.DB).delete(settings);
    const res = await app.request("/preferences", {}, testEnv);
    expect(res.status).toBe(200);
    expect(await res.text()).toContain("AltPress");
  });
});

describe("the reader pages' content policy", () => {
  it("allows fonts from the site itself, still no script, no frame and no other domain", () => {
    const policy = READER_HEADERS["content-security-policy"] ?? "";
    expect(policy).toContain("font-src 'self'");
    expect(policy).toContain("default-src 'none'");
    expect(policy).not.toMatch(/script-src/);
    expect(policy).toContain("frame-ancestors 'none'");
    expect(policy).not.toMatch(/font-src[^;]*https?:/);
  });
});
