import { env } from "cloudflare:test";
import { createDb, user } from "@altpress/db";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { outboxFor } from "../src/email";
import { isMagicLinkRequest, overSignInLimit } from "../src/signin-limit";
import { resetDatabase } from "./migrate";

const BASE_URL = "http://localhost:8787";
const FINGERPRINT = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
const ADDRESS = "203.0.113.77";
const KNOWN = "owner@example.test";
const UNKNOWN = "nobody@example.test";

const baseEnv = {
  ...env,
  ENV: "test",
  SITE_URL: BASE_URL,
  BETTER_AUTH_SECRET: "made-up-test-secret-that-is-long-enough-123456",
  MASTER_KEY: btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))),
  FINGERPRINT_KEY: FINGERPRINT,
};
const db = () => createDb(env.DB);

function limiter(allow: boolean, keys: string[] = []) {
  return {
    async limit({ key }: { key: string }) {
      keys.push(key);
      return { success: allow };
    },
  } as unknown as RateLimit;
}

function signIn(
  body: unknown,
  extraEnv: Record<string, unknown>,
  headers: Record<string, string> = { "cf-connecting-ip": ADDRESS },
  path = "/auth/sign-in/magic-link",
) {
  return createApp().request(
    `${BASE_URL}${path}`,
    {
      method: "POST",
      headers: { "content-type": "application/json", origin: BASE_URL, ...headers },
      body: typeof body === "string" ? body : JSON.stringify(body),
    },
    { ...baseEnv, ...extraEnv } as unknown as Env,
  );
}

const sent = () => outboxFor(baseEnv).messages.length;
const seen = async (res: Response) => ({
  status: res.status,
  type: res.headers.get("content-type"),
  body: await res.text(),
});

beforeEach(async () => {
  await resetDatabase();
  outboxFor(baseEnv).clear();
  await db()
    .insert(user)
    .values({ name: "Owner", email: KNOWN, emailVerified: true, role: "owner" });
});

describe("the sign-in limit", () => {
  it("lets a request through and sends the email when the limit is not reached", async () => {
    const res = await signIn({ email: KNOWN }, { SIGNIN_LIMITER: limiter(true) });
    expect(res.status).toBe(200);
    expect(sent()).toBe(1);
  });

  it("sends nothing over the limit, and answers exactly as for a normal request", async () => {
    const normal = await seen(await signIn({ email: KNOWN }, { SIGNIN_LIMITER: limiter(true) }));
    outboxFor(baseEnv).clear();
    const limited = await seen(await signIn({ email: KNOWN }, { SIGNIN_LIMITER: limiter(false) }));
    expect(sent()).toBe(0);
    expect(limited).toEqual(normal);
    expect(limited.status).toBe(200);
  });

  it("answers the same for a known and an unknown address, so nobody learns which exists", async () => {
    const known = await seen(await signIn({ email: KNOWN }, { SIGNIN_LIMITER: limiter(false) }));
    const unknown = await seen(
      await signIn({ email: UNKNOWN }, { SIGNIN_LIMITER: limiter(false) }),
    );
    expect(unknown).toEqual(known);
    // And a normal request answers the same for both too.
    const normalKnown = await seen(
      await signIn({ email: KNOWN }, { SIGNIN_LIMITER: limiter(true) }),
    );
    const normalUnknown = await seen(
      await signIn({ email: UNKNOWN }, { SIGNIN_LIMITER: limiter(true) }),
    );
    expect(normalUnknown).toEqual(normalKnown);
    expect(normalKnown).toEqual(known);
  });

  it("counts with a hash: neither the IP address nor the email is in the key", async () => {
    const keys: string[] = [];
    await signIn({ email: KNOWN }, { SIGNIN_LIMITER: limiter(true, keys) });
    expect(keys).toHaveLength(1);
    expect(keys[0]).not.toContain(ADDRESS);
    expect(keys[0]).not.toContain("owner");
    expect(keys[0]).not.toContain("example");
  });

  it("counts each IP address and email address pair apart, and the same pair together", async () => {
    const keys: string[] = [];
    const use = { SIGNIN_LIMITER: limiter(true, keys) };
    await signIn({ email: KNOWN }, use);
    await signIn({ email: KNOWN }, use);
    await signIn({ email: UNKNOWN }, use);
    await signIn({ email: KNOWN }, use, { "cf-connecting-ip": "198.51.100.5" });
    expect(keys[0]).toBe(keys[1]);
    expect(new Set(keys).size).toBe(3);
  });

  it("treats capitals and spaces in the email as the same address", async () => {
    const keys: string[] = [];
    const use = { SIGNIN_LIMITER: limiter(true, keys) };
    await signIn({ email: KNOWN }, use);
    await signIn({ email: ` ${KNOWN.toUpperCase()} ` }, use);
    expect(keys[0]).toBe(keys[1]);
  });

  it("still counts a request that has no IP address header, by email", async () => {
    const keys: string[] = [];
    await signIn({ email: KNOWN }, { SIGNIN_LIMITER: limiter(true, keys) }, {});
    expect(keys).toHaveLength(1);
    const res = await signIn({ email: KNOWN }, { SIGNIN_LIMITER: limiter(false) }, {});
    expect(await res.json()).toEqual({ status: true });
  });

  it("counts a path written with capitals or a closing slash", async () => {
    for (const path of ["/auth/sign-in/magic-link/", "/auth/Sign-In/Magic-Link"]) {
      outboxFor(baseEnv).clear();
      const res = await signIn(
        { email: KNOWN },
        { SIGNIN_LIMITER: limiter(false) },
        undefined,
        path,
      );
      expect(res.status).toBe(200);
      expect(sent()).toBe(0);
    }
  });

  it("goes on when the limiter fails or is missing", async () => {
    const broken = {
      async limit() {
        throw new Error("down");
      },
    } as unknown as RateLimit;
    expect((await signIn({ email: KNOWN }, { SIGNIN_LIMITER: broken })).status).toBe(200);
    expect(sent()).toBe(1);
    outboxFor(baseEnv).clear();
    expect((await signIn({ email: KNOWN }, { SIGNIN_LIMITER: undefined })).status).toBe(200);
    expect(sent()).toBe(1);
  });

  it("does not count other auth routes, other methods, or a body it cannot read", async () => {
    const keys: string[] = [];
    const use = { SIGNIN_LIMITER: limiter(false, keys) };
    const session = await createApp().request(
      `${BASE_URL}/auth/get-session`,
      { headers: { origin: BASE_URL } },
      { ...baseEnv, ...use } as unknown as Env,
    );
    expect(session.status).toBeLessThan(500);
    const broken = await signIn("not json", use);
    const noEmail = await signIn({ name: "x" }, use);
    expect(broken.status).toBeGreaterThanOrEqual(400);
    expect(noEmail.status).toBeGreaterThanOrEqual(400);
    expect(keys).toHaveLength(0);
  });
});

describe("isMagicLinkRequest and overSignInLimit", () => {
  const request = (method: string, path: string) =>
    new Request(`${BASE_URL}${path}`, { method, body: method === "GET" ? undefined : "{}" });

  it("matches only a POST to the magic link route", () => {
    expect(isMagicLinkRequest(request("POST", "/auth/sign-in/magic-link"))).toBe(true);
    expect(isMagicLinkRequest(request("GET", "/auth/sign-in/magic-link"))).toBe(false);
    expect(isMagicLinkRequest(request("POST", "/auth/sign-out"))).toBe(false);
    expect(isMagicLinkRequest(request("POST", "/auth/magic-link/verify"))).toBe(false);
    expect(isMagicLinkRequest(request("POST", "/api/v1/auth/sign-in/magic-link"))).toBe(false);
  });

  it("is a different key on a different day", async () => {
    const keys: string[] = [];
    const run = (day: string) =>
      overSignInLimit(
        new Request(`${BASE_URL}/auth/sign-in/magic-link`, {
          method: "POST",
          body: JSON.stringify({ email: KNOWN }),
        }),
        { ...baseEnv, SIGNIN_LIMITER: limiter(true, keys) } as unknown as Env,
        new Date(`${day}T10:00:00Z`),
      );
    await run("2026-12-30");
    await run("2026-12-31");
    expect(keys[0]).not.toBe(keys[1]);
  });
});
