import { env } from "cloudflare:test";
import { createAuth } from "@altpress/auth";
import { saveBotCheck } from "@altpress/core";
import { createKeyRing } from "@altpress/crypto";
import { createDb, secrets, subscribers, user } from "@altpress/db";
import { createTestOutbox } from "@altpress/email";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { outboxFor } from "../src/email";
import { resetDatabase } from "./migrate";

const BASE_URL = "http://localhost:8787";
const AUTH_SECRET = "made-up-test-secret-that-is-long-enough-123456";
const MASTER_KEY = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
const RING = createKeyRing([{ version: 1, key: MASTER_KEY }]);
const FINGERPRINT = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
const SITE_KEY = "0x4AAAAAAmadeUpSiteKey";
const SECRET_KEY = "0x4AAAAAAmadeUpSecretKey9f3a";

const testEnv = {
  ...env,
  ENV: "test",
  SITE_URL: BASE_URL,
  BETTER_AUTH_SECRET: AUTH_SECRET,
  MASTER_KEY,
} as unknown as Env;
const db = () => createDb(env.DB);
const owner = { type: "user", id: "usr_00000000000000000000000a", role: "owner" } as const;

type Seen = { secret: string; response: string; remoteip?: unknown };
let seen: Seen[];
let verdict: () => Response;
const fakeTurnstile = (async (_url: string | URL | Request, init?: RequestInit) => {
  seen.push(JSON.parse(String(init?.body)) as Seen);
  return verdict();
}) as typeof fetch;
const answer = (body: unknown) => new Response(JSON.stringify(body));
const app = () => createApp({ turnstileFetch: fakeTurnstile });

async function signIn(email: string, role: "owner" | "editor") {
  await db().insert(user).values({ name: "Example Person", email, emailVerified: true, role });
  const outbox = createTestOutbox({ ENV: "test" });
  const auth = createAuth({ db: db(), email: outbox, secret: AUTH_SECRET, baseURL: BASE_URL });
  const headers = new Headers({ origin: BASE_URL, host: "localhost:8787" });
  await auth.api.signInMagicLink({ body: { email }, headers });
  const url = outbox.messages.at(-1)?.text.match(/https?:\/\/\S+/)?.[0] ?? "";
  const token = new URL(url || BASE_URL).searchParams.get("token") ?? "";
  const response = await auth.api.magicLinkVerify({ query: { token }, headers, asResponse: true });
  return response.headers
    .getSetCookie()
    .map((line) => line.split(";")[0])
    .filter((pair) => pair?.includes("session_token"))
    .join("; ");
}

const settings = (cookie: string, method: string, body?: unknown) =>
  app().request(
    `${BASE_URL}/api/v1/settings/bot-check`,
    {
      method,
      headers: { cookie, ...(body === undefined ? {} : { "content-type": "application/json" }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    },
    testEnv,
  );

const post = (fields: Record<string, string>, extraEnv: Partial<Env> = {}, headers = {}) =>
  app().request(
    "/subscribe",
    {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", ...headers },
      body: new URLSearchParams(fields),
    },
    { ...testEnv, ...extraEnv } as Env,
  );

const postJson = (body: unknown) =>
  app().request(
    "/subscribe",
    {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify(body),
    },
    testEnv,
  );

beforeEach(async () => {
  await resetDatabase();
  outboxFor(testEnv).clear();
  seen = [];
  verdict = () => answer({ success: true });
});

describe("saving the Turnstile keys", () => {
  it("shows the check as off on a new site", async () => {
    const cookie = await signIn("owner@example.test", "owner");
    const res = await app().request(
      `${BASE_URL}/api/v1/settings`,
      { headers: { cookie } },
      testEnv,
    );
    expect(((await res.json()) as { botCheck: unknown }).botCheck).toEqual({
      enabled: false,
      siteKey: "",
      secretLastFour: "",
    });
  });

  it("tests the secret key, then saves it encrypted and shows only its last 4 characters", async () => {
    const cookie = await signIn("owner@example.test", "owner");
    verdict = () => answer({ success: false, "error-codes": ["invalid-input-response"] });
    const res = await settings(cookie, "PUT", { siteKey: SITE_KEY, secretKey: SECRET_KEY });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual({
      enabled: true,
      siteKey: SITE_KEY,
      secretLastFour: SECRET_KEY.slice(-4),
    });
    expect(JSON.stringify(body)).not.toContain(SECRET_KEY);
    const rows = await db().select().from(secrets);
    expect(JSON.stringify(rows)).not.toContain(SECRET_KEY);
    expect(seen[0]?.secret).toBe(SECRET_KEY);
    const log = await env.DB.prepare("select * from activity_entries").all();
    expect(JSON.stringify(log.results)).not.toContain(SECRET_KEY);
  });

  it("refuses a secret key that Turnstile does not know, and saves nothing", async () => {
    const cookie = await signIn("owner@example.test", "owner");
    verdict = () => answer({ success: false, "error-codes": ["invalid-input-secret"] });
    const res = await settings(cookie, "PUT", { siteKey: SITE_KEY, secretKey: SECRET_KEY });
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({
      error: { code: "invalid_input", field: "secretKey" },
    });
    expect(await db().select().from(secrets)).toHaveLength(0);
  });

  it("saves nothing when Turnstile cannot be reached", async () => {
    const cookie = await signIn("owner@example.test", "owner");
    const broken = createApp({
      turnstileFetch: (async () => {
        throw new Error("offline");
      }) as typeof fetch,
    });
    const res = await broken.request(
      `${BASE_URL}/api/v1/settings/bot-check`,
      {
        method: "PUT",
        headers: { cookie, "content-type": "application/json" },
        body: JSON.stringify({ siteKey: SITE_KEY, secretKey: SECRET_KEY }),
      },
      testEnv,
    );
    expect(res.status).toBe(502);
    expect(await db().select().from(secrets)).toHaveLength(0);
  });

  it("refuses keys with a bad shape", async () => {
    const cookie = await signIn("owner@example.test", "owner");
    const res = await settings(cookie, "PUT", { siteKey: "a b", secretKey: SECRET_KEY });
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ error: { field: "siteKey" } });
    expect(seen).toHaveLength(0);
  });

  it("is for the owner only", async () => {
    const cookie = await signIn("editor@example.test", "editor");
    const res = await settings(cookie, "PUT", { siteKey: SITE_KEY, secretKey: SECRET_KEY });
    expect(res.status).toBeGreaterThanOrEqual(401);
    expect(res.status).toBeLessThanOrEqual(404);
    expect(await db().select().from(secrets)).toHaveLength(0);
    expect((await settings("", "DELETE")).status).toBeGreaterThanOrEqual(401);
  });

  it("turns the check off", async () => {
    const cookie = await signIn("owner@example.test", "owner");
    await settings(cookie, "PUT", { siteKey: SITE_KEY, secretKey: SECRET_KEY });
    const res = await settings(cookie, "DELETE");
    expect(await res.json()).toMatchObject({ enabled: false, siteKey: "" });
  });
});

describe("the sign-up form with the check on", () => {
  beforeEach(() => saveBotCheck(db(), RING, owner, { siteKey: SITE_KEY, secretKey: SECRET_KEY }));

  it("shows a step page first, with the site key, and saves nothing yet", async () => {
    const res = await post({ email: "reader@example.test" });
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain(`data-sitekey="${SITE_KEY}"`);
    expect(html).toContain("https://challenges.cloudflare.com/turnstile/v0/api.js");
    expect(html).toContain('value="reader@example.test"');
    expect(res.headers.get("content-security-policy")).toContain(
      "script-src https://challenges.cloudflare.com",
    );
    expect(await db().select().from(subscribers)).toHaveLength(0);
    expect(outboxFor(testEnv).messages).toHaveLength(0);
  });

  it("does not let the email carried to the step page break out of its field", async () => {
    const html = await (await post({ email: '"><script>alert(1)</script>' })).text();
    expect(html).not.toContain("<script>alert(1)");
  });

  it("signs the person up when the check passes, and sends no IP address to Turnstile", async () => {
    const res = await post({ email: "reader@example.test", "cf-turnstile-response": "tok-1" });
    expect(await res.text()).toContain("Check your email");
    expect(seen).toEqual([{ secret: SECRET_KEY, response: "tok-1" }]);
    expect(await db().select().from(subscribers)).toHaveLength(1);
    expect(outboxFor(testEnv).messages).toHaveLength(1);
  });

  it("refuses a check that did not pass", async () => {
    verdict = () => answer({ success: false, "error-codes": ["timeout-or-duplicate"] });
    const res = await post({ email: "reader@example.test", "cf-turnstile-response": "tok-1" });
    expect(res.status).toBe(400);
    expect(await db().select().from(subscribers)).toHaveLength(0);
    expect(outboxFor(testEnv).messages).toHaveLength(0);
  });

  it("does not pass an answer that does not say success", async () => {
    verdict = () => answer({});
    const res = await post({ email: "reader@example.test", "cf-turnstile-response": "tok-1" });
    expect(res.status).toBe(400);
    expect(await db().select().from(subscribers)).toHaveLength(0);
  });

  it("refuses a token that is too long without asking Turnstile", async () => {
    const res = await post({
      email: "reader@example.test",
      "cf-turnstile-response": "x".repeat(2049),
    });
    expect(res.status).toBe(400);
    expect(seen).toHaveLength(0);
  });

  it("waits, and does not let anyone in, when Turnstile cannot be reached", async () => {
    verdict = () => {
      throw new Error("offline");
    };
    const res = await post({ email: "reader@example.test", "cf-turnstile-response": "tok-1" });
    expect(res.status).toBe(503);
    expect(await db().select().from(subscribers)).toHaveLength(0);
  });

  it("asks a script for the token in JSON", async () => {
    const missing = await postJson({ email: "reader@example.test" });
    expect(missing.status).toBe(400);
    expect(await missing.json()).toMatchObject({ error: { code: "bot_check_required" } });
    const ok = await postJson({ email: "reader@example.test", turnstileToken: "tok-1" });
    expect(await ok.json()).toEqual({ ok: true });
  });

  it("is skipped after the owner turns it off", async () => {
    const cookie = await signIn("owner@example.test", "owner");
    await settings(cookie, "DELETE");
    const res = await post({ email: "reader@example.test" });
    expect(await res.text()).toContain("Check your email");
    expect(seen).toHaveLength(0);
  });
});

describe("the limit for each reader", () => {
  const limiter = (allow: boolean, keys: string[] = []) =>
    ({
      async limit({ key }: { key: string }) {
        keys.push(key);
        return { success: allow };
      },
    }) as unknown as RateLimit;
  const ADDRESS = "203.0.113.9";

  it("answers 429 with Retry-After and saves nothing", async () => {
    const res = await post(
      { email: "reader@example.test" },
      { SUBSCRIBE_LIMITER: limiter(false), FINGERPRINT_KEY: FINGERPRINT },
      { "cf-connecting-ip": ADDRESS },
    );
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBe("60");
    expect(await db().select().from(subscribers)).toHaveLength(0);
  });

  it("counts with a hash, never the IP address", async () => {
    const keys: string[] = [];
    await post(
      { email: "reader@example.test" },
      { SUBSCRIBE_LIMITER: limiter(true, keys), FINGERPRINT_KEY: FINGERPRINT },
      { "cf-connecting-ip": ADDRESS },
    );
    expect(keys).toHaveLength(1);
    expect(keys[0]).not.toContain(ADDRESS);
  });

  it("counts nobody when there is no address", async () => {
    const keys: string[] = [];
    const res = await post(
      { email: "reader@example.test" },
      { SUBSCRIBE_LIMITER: limiter(false, keys), FINGERPRINT_KEY: FINGERPRINT },
    );
    expect(res.status).toBe(200);
    expect(keys).toHaveLength(0);
  });

  it("goes on when the limiter fails", async () => {
    const broken = {
      async limit() {
        throw new Error("down");
      },
    } as unknown as RateLimit;
    const res = await post(
      { email: "reader@example.test" },
      { SUBSCRIBE_LIMITER: broken, FINGERPRINT_KEY: FINGERPRINT },
      { "cf-connecting-ip": ADDRESS },
    );
    expect(res.status).toBe(200);
  });
});
