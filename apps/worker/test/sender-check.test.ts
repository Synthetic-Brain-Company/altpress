import { env } from "cloudflare:test";
import { createAuth } from "@altpress/auth";
import { createAgentKey, saveEmailSettings, saveResendKey } from "@altpress/core";
import { createKeyRing } from "@altpress/crypto";
import { createDb, user } from "@altpress/db";
import { createTestOutbox } from "@altpress/email";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { resetDatabase } from "./migrate";

const BASE_URL = "http://localhost:8787";
const AUTH_SECRET = "made-up-test-secret-that-is-long-enough-123456";
const MASTER_KEY = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
const RING = createKeyRing([{ version: 1, key: MASTER_KEY }]);
const OWNER_ID = "usr_00000000000000000000000a";
const owner = { type: "user", id: OWNER_ID, role: "owner" } as const;
const API_KEY = "re_madeUpKeyForTests123";
const testEnv = {
  ...env,
  ENV: "test",
  SITE_URL: BASE_URL,
  BETTER_AUTH_SECRET: AUTH_SECRET,
  MASTER_KEY,
} as unknown as Env;
const db = () => createDb(env.DB);

/** A fake Resend that lists these domains. It records what it was asked and with which key. */
function fakeResend(domains: { name: string; status: string }[] | Response) {
  const calls: { url: string; authorization: string | null }[] = [];
  const fetchFn: typeof fetch = async (input, init) => {
    calls.push({
      url: String(input),
      authorization: new Headers(init?.headers).get("authorization"),
    });
    if (domains instanceof Response) return domains.clone();
    return Response.json({
      data: domains.map((domain, index) => ({ id: `dom_${index}`, ...domain })),
    });
  };
  return { fetchFn, calls };
}

function appWith(fetchFn: typeof fetch) {
  return createApp({ settings: { resendFetch: () => fetchFn } });
}

async function signIn(email: string, role: "owner" | "editor" | "author") {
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

async function setUp(address = "hello@news.example.test") {
  await saveResendKey(db(), RING, owner, API_KEY);
  await saveEmailSettings(db(), RING, owner, { fromAddress: address, segmentId: "seg_made_up_1" });
}

function check(app: ReturnType<typeof createApp>, headers: Record<string, string>) {
  return app.request(`${BASE_URL}/api/v1/issues/sender-check`, { headers }, testEnv);
}

type Answer = { state: string; domain: string; message: string };

beforeEach(resetDatabase);

describe("GET /api/v1/issues/sender-check", () => {
  it("says ok for a verified domain, whatever the case of the address", async () => {
    await setUp("Hello@News.Example.Test");
    const resend = fakeResend([
      { name: "other.example.test", status: "pending" },
      { name: "news.example.test", status: "verified" },
    ]);
    const cookie = await signIn("owner@example.test", "owner");
    const res = await check(appWith(resend.fetchFn), { cookie });
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({
      state: "ok",
      domain: "news.example.test",
      message: "news.example.test is verified in Resend.",
    });
    // It asked Resend once, with the saved key, and the key is not in the answer.
    expect(resend.calls).toHaveLength(1);
    expect(resend.calls[0]?.url).toContain("/domains");
    expect(resend.calls[0]?.authorization).toBe(`Bearer ${API_KEY}`);
  });

  it("warns when the domain is not verified yet, and says what to do", async () => {
    await setUp();
    const cookie = await signIn("owner@example.test", "owner");
    for (const [status, words] of [
      ["pending", "not verified yet"],
      ["not_started", "not verified yet"],
      ["failed", "failed Resend's check"],
      ["temporary_failure", "failed Resend's check"],
      ["something_new", "not verified in Resend"],
    ] as const) {
      const resend = fakeResend([{ name: "news.example.test", status }]);
      const body = (await (await check(appWith(resend.fetchFn), { cookie })).json()) as Answer;
      expect(body.state).toBe("not_verified");
      expect(body.domain).toBe("news.example.test");
      expect(body.message).toContain(words);
      expect(body.message).toContain("news.example.test");
    }
  });

  it("warns when Resend does not list the domain, and a parent domain does not count", async () => {
    await setUp();
    const cookie = await signIn("owner@example.test", "owner");
    const resend = fakeResend([{ name: "example.test", status: "verified" }]);
    const body = (await (await check(appWith(resend.fetchFn), { cookie })).json()) as Answer;
    expect(body.state).toBe("unknown_domain");
    expect(body.message).toContain("does not list news.example.test");
  });

  it("matches a domain whatever the case Resend or the address uses", async () => {
    await setUp("hello@NEWS.example.test");
    const cookie = await signIn("owner@example.test", "owner");
    const resend = fakeResend([{ name: "News.Example.Test", status: "verified" }]);
    const body = (await (await check(appWith(resend.fetchFn), { cookie })).json()) as Answer;
    expect(body).toMatchObject({ state: "ok", domain: "news.example.test" });
  });

  it("says it is not set up when there is an address but no key", async () => {
    await saveEmailSettings(db(), RING, owner, {
      fromAddress: "hello@news.example.test",
      segmentId: "seg_made_up_1",
    });
    const cookie = await signIn("owner@example.test", "owner");
    const resend = fakeResend([{ name: "news.example.test", status: "verified" }]);
    const body = (await (await check(appWith(resend.fetchFn), { cookie })).json()) as Answer;
    expect(body).toMatchObject({ state: "not_set_up", domain: "news.example.test" });
    expect(resend.calls).toHaveLength(0);
  });

  it("explains resend.dev without asking Resend", async () => {
    await setUp("onboarding@resend.dev");
    const cookie = await signIn("owner@example.test", "owner");
    const resend = fakeResend([]);
    const body = (await (await check(appWith(resend.fetchFn), { cookie })).json()) as Answer;
    expect(body.state).toBe("test_domain");
    expect(body.message).toContain("only delivers it to your own address");
    expect(resend.calls).toHaveLength(0);
  });

  it("says it is not set up, without asking Resend, when the key or the address is missing", async () => {
    const cookie = await signIn("owner@example.test", "owner");
    const resend = fakeResend([]);
    const app = appWith(resend.fetchFn);
    expect(((await (await check(app, { cookie })).json()) as Answer).state).toBe("not_set_up");
    await saveResendKey(db(), RING, owner, API_KEY);
    const keyOnly = (await (await check(app, { cookie })).json()) as Answer;
    expect(keyOnly).toMatchObject({ state: "not_set_up", domain: "" });
    expect(keyOnly.message).toContain("Settings, Email sending");
    expect(resend.calls).toHaveLength(0);
  });

  it("an editor may ask, an author, a key and a visitor may not", async () => {
    await setUp();
    await signIn("owner@example.test", "owner");
    const editor = await signIn("editor@example.test", "editor");
    const author = await signIn("author@example.test", "author");
    const key = await createAgentKey(db(), owner, {
      name: "K",
      scopes: ["send:request", "posts:read"],
    });
    const resend = fakeResend([{ name: "news.example.test", status: "verified" }]);
    const app = appWith(resend.fetchFn);
    expect((await check(app, { cookie: editor })).status).toBe(200);
    const calls = resend.calls.length;
    expect((await check(app, { cookie: author })).status).toBe(403);
    expect((await check(app, { authorization: `Bearer ${key.secret}` })).status).toBe(403);
    expect((await check(app, {})).status).toBe(401);
    expect(resend.calls).toHaveLength(calls);
  });

  it("says why when Resend cannot answer, and never shows the key", async () => {
    await setUp();
    const cookie = await signIn("owner@example.test", "owner");
    for (const [status, text] of [
      [500, "could not answer right now"],
      [401, "does not accept this key"],
    ] as const) {
      const resend = fakeResend(Response.json({ message: "no" }, { status }));
      const res = await check(appWith(resend.fetchFn), { cookie });
      expect(res.status).toBe(502);
      const raw = await res.text();
      expect(raw).toContain("email_failed");
      expect(raw).toContain(text);
      expect(raw).not.toContain(API_KEY);
    }
  });
});
