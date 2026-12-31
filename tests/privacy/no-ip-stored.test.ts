import { env } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../../apps/worker/src/app";
import { outboxFor } from "../../apps/worker/src/email";
import { limitSearch } from "../../apps/worker/src/search-limit";
import { resetDatabase } from "../../apps/worker/test/migrate";
import { createAuth } from "../../packages/auth/src/index";
import { createDb, subscribers, user } from "../../packages/db/src/index";
import { createTestOutbox } from "../../packages/email/src/index";

// CLAUDE.md > Hard rule 4: never store, log or queue a reader's IP address. This sends requests
// with a known IP through the public doors, then searches every table, every KV value, every log
// line, every email and every key given to the rate limiters for that IP.

const IPS = ["203.0.113.77", "2001:db8:abcd:12::77"];
const FINGERPRINT = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
const MASTER_KEY = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
const AUTH_SECRET = "made-up-test-secret-that-is-long-enough-123456";
const BASE_URL = "https://news.example.test";

const limiterKeys: string[] = [];
const limiter = {
  limit: async ({ key }: { key: string }) => {
    limiterKeys.push(key);
    return { success: true };
  },
};
const testEnv = {
  ...env,
  ENV: "test",
  SITE_URL: BASE_URL,
  BETTER_AUTH_SECRET: AUTH_SECRET,
  FINGERPRINT_KEY: FINGERPRINT,
  MASTER_KEY,
  SUBSCRIBE_LIMITER: limiter,
  SEARCH_LIMITER: limiter,
} as unknown as Env;
const db = () => createDb(env.DB);
const app = createApp();

/** The headers a request carries when it comes through Cloudflare, with a known IP. */
const withIp = (ip: string, extra: Record<string, string> = {}) => ({
  "cf-connecting-ip": ip,
  "x-forwarded-for": ip,
  "x-real-ip": ip,
  ...extra,
});

const logged: string[] = [];

/** Every row of every table in D1, as one string. */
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

/** Every key and value in KV. */
async function everythingInKv(): Promise<string> {
  const listed = await env.KV.list();
  const parts: string[] = [];
  for (const { name } of listed.keys) parts.push(`${name}=${await env.KV.get(name)}`);
  return parts.join("\n");
}

async function everything(): Promise<string> {
  const mail = JSON.stringify(outboxFor(testEnv).messages);
  return [
    await everythingInD1(),
    await everythingInKv(),
    logged.join("\n"),
    mail,
    limiterKeys.join("\n"),
  ].join("\n");
}

async function signIn(ip: string) {
  await db().insert(user).values({
    name: "Example Person",
    email: "owner@example.com",
    emailVerified: true,
    role: "owner",
  });
  const outbox = createTestOutbox({ ENV: "test" });
  const auth = createAuth({ db: db(), email: outbox, secret: AUTH_SECRET, baseURL: BASE_URL });
  const headers = new Headers(withIp(ip, { origin: BASE_URL, host: "news.example.test" }));
  await auth.api.signInMagicLink({ body: { email: "owner@example.com" }, headers });
  const link = outbox.messages.at(-1)?.text.match(/https?:\/\/\S+/)?.[0] ?? "";
  const token = new URL(link || BASE_URL).searchParams.get("token") ?? "";
  const response = await auth.api.magicLinkVerify({ query: { token }, headers, asResponse: true });
  return response.headers
    .getSetCookie()
    .map((line) => line.split(";")[0])
    .filter((pair) => pair?.includes("session_token"))
    .join("; ");
}

beforeEach(async () => {
  await resetDatabase();
  outboxFor(testEnv).clear();
  limiterKeys.length = 0;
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

describe("the sign-in library", () => {
  const source = import.meta.glob("../../packages/auth/src/index.ts", {
    query: "?raw",
    import: "default",
    eager: true,
  }) as Record<string, string>;

  it("has its own IP tracking off, and drops the IP and device again before a session is saved", () => {
    const text = Object.values(source)[0] ?? "";
    expect(text).toContain("disableIpTracking: true");
    expect(text).toMatch(/ipAddress: null, userAgent: null/);
  });
});

describe("the scan itself", () => {
  it("finds an IP when one is stored, in D1, in KV, in a log line and in a limiter key", async () => {
    expect(await everything()).not.toContain(IPS[0]);
    await db()
      .insert(subscribers)
      .values({ email: "a@example.test", source: IPS[0], requestedAt: new Date(0) });
    expect(await everythingInD1()).toContain(IPS[0]);
    await resetDatabase();
    await env.KV.put("probe", `seen ${IPS[0]}`);
    expect(await everythingInKv()).toContain(IPS[0]);
    await env.KV.delete("probe");
    console.log(`from ${IPS[0]}`);
    expect(logged.join("\n")).toContain(IPS[0]);
    limiterKeys.push(`subscribe:${IPS[0]}`);
    expect(await everything()).toContain(IPS[0]);
  });
});

describe.each(IPS)("a reader at %s", (ip) => {
  it("leaves no trace of the IP after sign-up, confirm, preferences and unsubscribe", async () => {
    const post = (path: string, body: Record<string, string>) =>
      app.request(
        path,
        {
          method: "POST",
          headers: withIp(ip, { "content-type": "application/x-www-form-urlencoded" }),
          body: new URLSearchParams(body),
        },
        testEnv,
      );
    expect((await post("/subscribe", { email: "reader@example.test" })).status).toBe(200);
    const token = outboxFor(testEnv)
      .messages.at(-1)
      ?.text.match(/\/confirm\/([A-Za-z0-9_-]{32})/)?.[1];
    expect(token).toBeTruthy();
    await app.request(`/confirm/${token}`, { headers: withIp(ip) }, testEnv);
    await post(`/confirm/${token}`, {});
    await post("/preferences", { email: "reader@example.test" });
    await app.request("/preferences", { headers: withIp(ip) }, testEnv);
    await app.request("/unsubscribe/not-a-real-token", { headers: withIp(ip) }, testEnv);
    await post("/unsubscribe/not-a-real-token", {});
    // The limiter was really asked, so this test is not passing because the IP path never ran.
    expect(limiterKeys.length).toBeGreaterThan(0);
    expect(await everything()).not.toContain(ip);
  });

  it("leaves no trace of the IP after a search, even over the limit", async () => {
    const request = new Request("https://news.example.test/search?q=water", {
      headers: withIp(ip),
    });
    expect(await limitSearch(request, testEnv)).toBeNull();
    const over = {
      ...testEnv,
      SEARCH_LIMITER: {
        limit: async ({ key }: { key: string }) => {
          limiterKeys.push(key);
          return { success: false };
        },
      },
    } as unknown as Env;
    const refused = await limitSearch(request, over);
    expect(refused?.status).toBe(429);
    expect(limiterKeys.length).toBe(2);
    expect(await refused?.text()).not.toContain(ip);
    expect(await everything()).not.toContain(ip);
  });

  it("leaves no trace of the IP after an owner signs in and uses the API", async () => {
    const cookie = await signIn(ip);
    expect(cookie).not.toBe("");
    const res = await app.request("/api/v1/settings", { headers: withIp(ip, { cookie }) }, testEnv);
    expect(res.status).toBe(200);
    const sessions = await env.DB.prepare("SELECT ip_address, user_agent FROM session").all<{
      ip_address: string | null;
      user_agent: string | null;
    }>();
    expect(sessions.results.length).toBeGreaterThan(0);
    for (const row of sessions.results) {
      expect(row.ip_address).toBeNull();
      expect(row.user_agent).toBeNull();
    }
    expect(await everything()).not.toContain(ip);
  });
});
