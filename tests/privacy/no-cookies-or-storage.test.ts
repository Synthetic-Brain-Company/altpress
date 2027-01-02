import { env } from "cloudflare:test";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../../apps/worker/src/app";
import { outboxFor } from "../../apps/worker/src/email";
import { buildSiteCode } from "../../apps/worker/src/site-code";
import { resetDatabase } from "../../apps/worker/test/migrate";
import { SITE_SCRIPT_SOURCE } from "../../packages/analytics/src/index";

// CLAUDE.md > Hard rule 4: the reader site sets no cookies and uses no localStorage, IndexedDB or
// session storage. Reader pages are made by Astro, which the Workers pool cannot run, so their
// source is checked. Every public route is called and must set no cookie.

const FINGERPRINT = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
const testEnv = {
  ...env,
  ENV: "test",
  SITE_URL: "https://news.example.test",
  FINGERPRINT_KEY: FINGERPRINT,
} as unknown as Env;
const app = createApp();

const reader = import.meta.glob(
  [
    "../../apps/worker/src/layouts/Reader.astro",
    "../../apps/worker/src/pages/*.astro",
    "../../apps/worker/src/pages/category/*.astro",
    "../../apps/worker/src/pages/tag/*.astro",
  ],
  { query: "?raw", import: "default", eager: true },
) as Record<string, string>;
const publicRoutes = import.meta.glob(
  [
    "../../apps/worker/src/{reader,subscribe-routes,preferences-routes,unsubscribe-routes,click-routes,search-limit,subscribe-limit,site-code,edge-cache}.ts",
  ],
  { query: "?raw", import: "default", eager: true },
) as Record<string, string>;

/** The code without comments, so a sentence about a rule is not mistaken for the rule. */
const code = (source: string) =>
  source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

const STORAGE = /document\.cookie|localStorage|sessionStorage|indexedDB|set-cookie|setCookie/i;

beforeEach(async () => {
  await resetDatabase();
  outboxFor(testEnv).clear();
});

describe("the reader pages and the public routes, as source", () => {
  it("has files to check", () => {
    expect(Object.keys(reader).length).toBeGreaterThanOrEqual(6);
    expect(Object.keys(publicRoutes).length).toBe(9);
  });

  it("use no cookie and no browser storage", () => {
    for (const [name, source] of [...Object.entries(reader), ...Object.entries(publicRoutes)]) {
      // edge-cache.ts only names the header, to skip caching a response that has one.
      if (name.endsWith("/edge-cache.ts")) continue;
      expect(code(source), name).not.toMatch(STORAGE);
    }
  });

  it("send one script of their own, the site stats script, and no other", () => {
    // The layout writes that script into the page, and it is checked for cookies and storage in
    // tests/privacy/site-stats.test.ts. Every other file has no script at all (D-171).
    for (const [name, source] of Object.entries(reader)) {
      const tags = code(source).match(/<script\b[^>]*>/gi) ?? [];
      expect(tags, name).toEqual(
        name.endsWith("/layouts/Reader.astro")
          ? ["<script is:inline set:html={SITE_SCRIPT} />"]
          : [],
      );
    }
  });
});

describe("the site code, when the owner has set nothing", () => {
  it("adds only the site stats script to the strict content policy", async () => {
    const built = await buildSiteCode({
      gaId: "",
      gtmId: "",
      head: "",
      bodyStart: "",
      bodyEnd: "",
    });
    expect(built.parts).toEqual({ head: "", bodyStart: "", bodyEnd: "" });
    const policy = built.headers["content-security-policy"] ?? "";
    expect(policy).toMatch(/^default-src 'none'/);
    // One script, named by its hash (so no 'unsafe-inline' and no address), and it may talk only to this site.
    expect(policy.match(/script-src [^;]*/g)).toEqual([`script-src ${SITE_SCRIPT_SOURCE}`]);
    expect(policy).toContain("connect-src 'self'");
  });
});

describe("what the public routes send back", () => {
  const get = (path: string) => app.request(path, {}, testEnv);
  const post = (path: string, body: Record<string, string>) =>
    app.request(
      path,
      {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams(body),
      },
      testEnv,
    );

  it("sets no cookie on any of them", async () => {
    await post("/subscribe", { email: "reader@example.test" });
    const token = outboxFor(testEnv)
      .messages.at(-1)
      ?.text.match(/\/confirm\/([A-Za-z0-9_-]{32})/)?.[1];
    expect(token).toBeTruthy();
    const answers: [string, Response][] = [
      ["GET /robots.txt", await get("/robots.txt")],
      ["GET /sitemap.xml", await get("/sitemap.xml")],
      ["GET /rss.xml", await get("/rss.xml")],
      ["GET /llms.txt", await get("/llms.txt")],
      ["POST /subscribe", await post("/subscribe", { email: "other@example.test" })],
      ["GET /confirm", await get(`/confirm/${token}`)],
      ["POST /confirm", await post(`/confirm/${token}`, {})],
      ["GET /preferences", await get("/preferences")],
      ["POST /preferences", await post("/preferences", { email: "reader@example.test" })],
      ["GET /unsubscribe", await get("/unsubscribe/not-a-real-token")],
      ["POST /unsubscribe", await post("/unsubscribe/not-a-real-token", {})],
      ["GET /e/c", await get("/e/c/iss_doesnotexist/1")],
    ];
    for (const [name, response] of answers) {
      expect(response.headers.get("set-cookie"), name).toBeNull();
    }
    // At least some of them really answered, so this is not passing on a list of 404s.
    expect(answers.filter(([, response]) => response.status === 200).length).toBeGreaterThanOrEqual(
      5,
    );
  });
});
