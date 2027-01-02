import { env } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../../apps/worker/src/app";
import { resetDatabase } from "../../apps/worker/test/migrate";

// CLAUDE.md > Hard rules 4, and docs/ANALYTICS.md > Site script. The site stats count visitors
// without a cookie and without keeping an address. This sends views and pings with a known
// address and browser name through the public doors, then searches every table, every KV value
// and every log line for them. It also checks the script and the routes as source.

const IPS = ["203.0.113.91", "2001:db8:abcd:12::91"];
const AGENT = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36";
const FINGERPRINT = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
const testEnv = {
  ...env,
  ENV: "test",
  SITE_URL: "https://news.example.test",
  FINGERPRINT_KEY: FINGERPRINT,
} as unknown as Env;
const app = createApp();
const BASE_URL = "https://news.example.test";

const logged: string[] = [];

async function everythingInD1(): Promise<string> {
  const tables = await env.DB.prepare(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%'",
  ).all<{ name: string }>();
  const parts: string[] = [];
  for (const { name } of tables.results) {
    // Table names come from sqlite_master, never from a request.
    const rows = await env.DB.prepare(`SELECT * FROM "${name.replaceAll('"', '""')}"`).all();
    parts.push(`${name}: ${JSON.stringify(rows.results)}`);
  }
  return parts.join("\n");
}

async function everythingInKv(): Promise<string> {
  const listed = await env.KV.list();
  const parts: string[] = [];
  for (const { name } of listed.keys) parts.push(`${name}=${await env.KV.get(name)}`);
  return parts.join("\n");
}

const everything = async () =>
  [await everythingInD1(), await everythingInKv(), logged.join("\n")].join("\n");

function send(path: string, body: unknown, ip: string) {
  return app.request(
    `${BASE_URL}${path}`,
    {
      method: "POST",
      body: JSON.stringify(body),
      headers: {
        "user-agent": AGENT,
        "cf-connecting-ip": ip,
        "x-forwarded-for": ip,
        "x-real-ip": ip,
      },
    },
    testEnv,
  );
}

beforeEach(async () => {
  await resetDatabase();
  logged.length = 0;
  for (const method of ["log", "info", "warn", "error", "debug"] as const) {
    vi.spyOn(console, method).mockImplementation((...args: unknown[]) => {
      logged.push(
        args.map((arg) => (typeof arg === "string" ? arg : JSON.stringify(arg))).join(" "),
      );
    });
  }
});

afterEach(() => vi.restoreAllMocks());

describe("the site stats", () => {
  it("keep no address and no browser name, in D1, in KV or in a log line", async () => {
    let index = 0;
    for (const ip of IPS) {
      index += 1;
      const id = `${String(index).repeat(16)}`;
      expect(
        (await send("/e/v", { i: id, p: "/welcome", r: "https://example.com/" }, ip)).status,
      ).toBe(204);
      expect((await send("/e/p", { i: id, s: 30, d: 80 }, ip)).status).toBe(204);
    }
    const scan = await everything();
    expect(scan).toContain("/welcome");
    for (const ip of IPS) expect(scan).not.toContain(ip);
    expect(scan).not.toContain("Mozilla");
    expect(scan).not.toContain("Chrome/120");
  });

  it("set no cookie on a view or a ping", async () => {
    const view = await send("/e/v", { i: "a".repeat(16), p: "/" }, IPS[0] as string);
    const ping = await send("/e/p", { i: "a".repeat(16), s: 1, d: 1 }, IPS[0] as string);
    for (const answer of [view, ping]) expect(answer.headers.get("set-cookie")).toBeNull();
  });

  it("give the same person a different name each day", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(new Date("2027-01-02T10:00:00Z"));
      await send("/e/v", { i: "a".repeat(16), p: "/a" }, IPS[0] as string);
      vi.setSystemTime(new Date("2027-01-03T10:00:00Z"));
      await send("/e/v", { i: "b".repeat(16), p: "/a" }, IPS[0] as string);
    } finally {
      vi.useRealTimers();
    }
    const rows = await env.DB.prepare("SELECT visitor FROM site_views ORDER BY id").all<{
      visitor: string;
    }>();
    expect(rows.results).toHaveLength(2);
    expect(rows.results[0]?.visitor).not.toBe(rows.results[1]?.visitor);
  });

  it("have no column for an address or a browser", async () => {
    const columns = await env.DB.prepare("PRAGMA table_info(site_views)").all<{ name: string }>();
    const names = columns.results.map((column) => column.name);
    expect(names.length).toBeGreaterThan(5);
    for (const name of names) expect(name).not.toMatch(/ip|addr|agent|browser|cookie|session/i);
  });
});

describe("the script and the routes, as source", () => {
  const files = import.meta.glob(
    ["../../packages/analytics/src/site-view.ts", "../../apps/worker/src/site-stats-routes.ts"],
    { query: "?raw", import: "default", eager: true },
  ) as Record<string, string>;

  /** The code without comments, so a sentence about a rule is not mistaken for the rule. */
  const code = (source: string) =>
    source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

  it("use no cookie and no browser storage", () => {
    expect(Object.keys(files)).toHaveLength(2);
    for (const [name, source] of Object.entries(files)) {
      expect(code(source), name).not.toMatch(
        /document\.cookie|localStorage|sessionStorage|indexedDB|set-cookie|setCookie/i,
      );
    }
  });

  it("never write the address anywhere but into the hash", () => {
    const routes = code(
      Object.entries(files).find(([name]) => name.endsWith("routes.ts"))?.[1] ?? "",
    );
    // The one place the address header is read.
    expect(routes.match(/cf-connecting-ip/g)).toHaveLength(1);
    expect(routes).not.toMatch(/console\./);
  });
});
