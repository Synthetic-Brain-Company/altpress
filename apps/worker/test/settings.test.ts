import { env } from "cloudflare:test";
import { createAuth } from "@altpress/auth";
import { loadSendingConfig, useSecret } from "@altpress/core";
import { createKeyRing } from "@altpress/crypto";
import { activityEntries, createDb, eq, secrets, user } from "@altpress/db";
import { createTestOutbox } from "@altpress/email";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { emailFor } from "../src/email";
import { siteInfo } from "../src/site";
import { resetDatabase } from "./migrate";

const BASE_URL = "http://localhost:8787";
const AUTH_SECRET = "made-up-test-secret-that-is-long-enough-123456";
const randomKey = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
const MASTER_KEY = randomKey();
const RING = createKeyRing([{ version: 1, key: MASTER_KEY }]);
// Built from parts so no scanner mistakes a made-up test value for a real key.
const fakeKey = (tail: string) => ["re", tail].join("_");
const API_KEY = fakeKey("madeUpKeyForTests_8f2a");

const testEnv = { ...env, SITE_URL: BASE_URL, BETTER_AUTH_SECRET: AUTH_SECRET, MASTER_KEY };
const db = () => createDb(env.DB);

type Call = { url: string; authorization: string | null };
let calls: Call[];
let resendAnswer: (url: string) => Response;

const fakeResend = () =>
  (async (input: string | URL | Request, init?: RequestInit) => {
    const headers = new Headers(init?.headers);
    calls.push({ url: String(input), authorization: headers.get("authorization") });
    return resendAnswer(String(input));
  }) as typeof fetch;

const app = () => createApp({ settings: { resendFetch: fakeResend } });
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

/** Signs a person in with the emailed link and returns the cookie a browser would send. */
async function signIn(email: string, role: "owner" | "editor") {
  await db().insert(user).values({ name: "Example Person", email, emailVerified: true, role });
  const outbox = createTestOutbox({ ENV: "test" });
  const auth = createAuth({ db: db(), email: outbox, secret: AUTH_SECRET, baseURL: BASE_URL });
  const headers = new Headers({ origin: BASE_URL, host: "localhost:8787" });
  await auth.api.signInMagicLink({ body: { email }, headers });
  const url = outbox.messages.at(-1)?.text.match(/https?:\/\/\S+/)?.[0] ?? "";
  const token = new URL(url || BASE_URL).searchParams.get("token") ?? "";
  const response = await auth.api.magicLinkVerify({ query: { token }, headers, asResponse: true });
  const cookie = response.headers
    .getSetCookie()
    .map((line) => line.split(";")[0])
    .filter((pair) => pair?.includes("session_token"))
    .join("; ");
  expect(cookie).not.toBe("");
  return cookie;
}

function request(
  path: string,
  cookie: string,
  method = "GET",
  body?: unknown,
  type = "application/json",
) {
  return app().request(
    `${BASE_URL}/api/v1/settings${path}`,
    {
      method,
      headers: { cookie, ...(body === undefined ? {} : { "content-type": type }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    },
    testEnv,
  );
}

let ownerCookie: string;

beforeEach(async () => {
  await resetDatabase();
  calls = [];
  resendAnswer = () => json({ data: [] });
  ownerCookie = await signIn("owner@example.com", "owner");
});

describe("who may use the settings routes", () => {
  it("asks a visitor to sign in", async () => {
    const response = await request("", "");
    expect(response.status).toBe(401);
    expect(((await response.json()) as { error: { code: string } }).error.code).toBe(
      "not_signed_in",
    );
  });

  it("refuses an editor on every route", async () => {
    const editor = await signIn("editor@example.com", "editor");
    const checks: [string, string, unknown?][] = [
      ["", "GET"],
      ["", "PATCH", { email: { fromName: "Me" } }],
      ["/email/resend-key", "PUT", { apiKey: API_KEY }],
      ["/email/segments", "GET"],
      ["/email/domains", "GET"],
    ];
    for (const [path, method, body] of checks) {
      const response = await request(path, editor, method, body);
      expect(response.status, `${method} ${path}`).toBe(403);
    }
    expect(calls).toHaveLength(0);
    expect(await db().select().from(secrets)).toHaveLength(0);
  });

  it("wants a JSON body on writes", async () => {
    const response = await request("", ownerCookie, "PATCH", { email: {} }, "text/plain");
    expect(response.status).toBe(400);
  });
});

describe("the Resend key", () => {
  it("starts as not connected", async () => {
    const body = (await (await request("", ownerCookie)).json()) as {
      email: { connected: boolean; keyLastFour: string; rules: Record<string, boolean> };
    };
    expect(body.email.connected).toBe(false);
    expect(body.email.keyLastFour).toBe("");
    expect(body.email.rules).toEqual({
      doubleOptIn: true,
      oneClickUnsubscribe: true,
      stopAfterHardBounce: true,
    });
  });

  it("tests the key, saves it encrypted and never hands it back", async () => {
    const response = await request("/email/resend-key", ownerCookie, "PUT", { apiKey: API_KEY });
    expect(response.status).toBe(200);
    expect(calls[0]).toEqual({
      url: "https://api.resend.com/domains?limit=1",
      authorization: `Bearer ${API_KEY}`,
    });

    const answers = [
      JSON.stringify(await response.json()),
      JSON.stringify(await (await request("", ownerCookie)).json()),
    ];
    for (const text of answers) expect(text).not.toContain(API_KEY);
    expect(answers[1]).toContain("8f2a");

    const [row] = await db().select().from(secrets).where(eq(secrets.name, "resend.apiKey"));
    expect(row?.id).toMatch(/^sec_[0-9A-Za-z]{24}$/);
    expect(JSON.stringify(row)).not.toContain(API_KEY);
    expect(row?.lastFour).toBe("8f2a");
    expect(await useSecret(db(), RING, "resend.apiKey")).toBe(API_KEY);

    const activity = JSON.stringify(await db().select().from(activityEntries));
    expect(activity).toContain("secret.saved");
    expect(activity).not.toContain(API_KEY);
  });

  it("does not save a key that Resend refuses", async () => {
    resendAnswer = () => json({ name: "validation_error" }, 401);
    const response = await request("/email/resend-key", ownerCookie, "PUT", { apiKey: API_KEY });
    expect(response.status).toBe(400);
    const body = (await response.json()) as { error: { code: string; field: string } };
    expect(body.error).toMatchObject({ code: "invalid_input", field: "apiKey" });
    expect(await db().select().from(secrets)).toHaveLength(0);
  });

  it("tells the owner when the key can only send", async () => {
    resendAnswer = () => json({ name: "restricted_api_key" }, 401);
    const response = await request("/email/resend-key", ownerCookie, "PUT", { apiKey: API_KEY });
    expect(response.status).toBe(400);
    expect(JSON.stringify(await response.json())).toContain("full access");
    expect(await db().select().from(secrets)).toHaveLength(0);
  });

  it("answers 502 when Resend is down, and keeps the old key", async () => {
    await request("/email/resend-key", ownerCookie, "PUT", { apiKey: API_KEY });
    resendAnswer = () => json({}, 503);
    const response = await request("/email/resend-key", ownerCookie, "PUT", {
      apiKey: fakeKey("other_key_1234"),
    });
    expect(response.status).toBe(502);
    expect(await useSecret(db(), RING, "resend.apiKey")).toBe(API_KEY);
  });

  it("replaces a saved key and keeps one row", async () => {
    await request("/email/resend-key", ownerCookie, "PUT", { apiKey: API_KEY });
    const replacement = fakeKey("replacement_key_77aa");
    await request("/email/resend-key", ownerCookie, "PUT", { apiKey: replacement });
    expect(await db().select().from(secrets)).toHaveLength(1);
    expect(await useSecret(db(), RING, "resend.apiKey")).toBe(replacement);
  });

  it("will not decrypt a value moved to another row", async () => {
    await request("/email/resend-key", ownerCookie, "PUT", { apiKey: API_KEY });
    const [row] = await db().select().from(secrets);
    await db()
      .insert(secrets)
      .values({
        ...(row as typeof secrets.$inferSelect),
        id: "sec_copyOfTheRowMovedHere1",
        name: "other.name",
      });
    await expect(useSecret(db(), RING, "other.name")).rejects.toThrow();
  });

  it("will not decrypt with a different master key", async () => {
    await request("/email/resend-key", ownerCookie, "PUT", { apiKey: API_KEY });
    const other = createKeyRing([{ version: 1, key: randomKey() }]);
    await expect(useSecret(db(), other, "resend.apiKey")).rejects.toThrow();
  });
});

describe("sender and segment", () => {
  it("saves the sender, and stores the segment ID encrypted", async () => {
    const response = await request("", ownerCookie, "PATCH", {
      email: {
        fromName: "  Kavya at Small Print ",
        fromAddress: "kavya@example.com",
        segmentId: "seg_abc123",
      },
    });
    expect(response.status).toBe(200);
    const body = (await response.json()) as { email: Record<string, string> };
    expect(body.email).toMatchObject({
      fromName: "Kavya at Small Print",
      fromAddress: "kavya@example.com",
      segmentId: "seg_abc123",
    });
    const [row] = await db().select().from(secrets).where(eq(secrets.name, "resend.segmentId"));
    expect(JSON.stringify(row)).not.toContain("seg_abc123");
    expect(row?.lastFour).toBe("");
  });

  it("builds the From line for sending", async () => {
    await request("/email/resend-key", ownerCookie, "PUT", { apiKey: API_KEY });
    expect(await loadSendingConfig(db(), RING)).toBeNull();
    await request("", ownerCookie, "PATCH", {
      email: { fromName: 'Kavya "K" Rao', fromAddress: "kavya@example.com" },
    });
    expect(await loadSendingConfig(db(), RING)).toEqual({
      apiKey: API_KEY,
      from: '"Kavya \\"K\\" Rao" <kavya@example.com>',
    });
  });

  it("refuses bad input with the field name", async () => {
    const cases: [unknown, string][] = [
      [{ email: { fromAddress: "not-an-address" } }, "fromAddress"],
      [{ email: { fromAddress: "a@b.co\r\nBcc: x@y.zz" } }, "fromAddress"],
      [{ email: { fromName: "Line\nbreak" } }, "fromName"],
      [{ email: { fromName: "   " } }, "fromName"],
      [{ email: { segmentId: "has spaces" } }, "email.segmentId"],
      [{ email: { surprise: 1 } }, ""],
      [{ nope: true }, ""],
    ];
    for (const [body, field] of cases) {
      const response = await request("", ownerCookie, "PATCH", body);
      expect(response.status, JSON.stringify(body)).toBe(400);
      const answer = (await response.json()) as { error: { code: string; field: string | null } };
      expect(answer.error.code).toBe("invalid_input");
      if (field) expect(answer.error.field).toBe(field);
    }
  });
});

describe("domains and segments from Resend", () => {
  it("ask for a key first", async () => {
    for (const path of ["/email/segments", "/email/domains"]) {
      const response = await request(path, ownerCookie);
      expect(response.status).toBe(422);
      expect(((await response.json()) as { error: { code: string } }).error.code).toBe(
        "resend_not_connected",
      );
    }
    expect(calls).toHaveLength(0);
  });

  it("list segments with the saved key", async () => {
    await request("/email/resend-key", ownerCookie, "PUT", { apiKey: API_KEY });
    calls = [];
    resendAnswer = () => json({ data: [{ id: "seg_1", name: "All subscribers" }] });
    const response = await request("/email/segments", ownerCookie);
    expect(await response.json()).toEqual({ data: [{ id: "seg_1", name: "All subscribers" }] });
    expect(calls[0]?.authorization).toBe(`Bearer ${API_KEY}`);
  });

  it("list domains with their records", async () => {
    await request("/email/resend-key", ownerCookie, "PUT", { apiKey: API_KEY });
    resendAnswer = (url) =>
      url.endsWith("/domains/d1")
        ? json({
            records: [
              { record: "SPF", type: "TXT", name: "send", value: "v=spf1", status: "verified" },
              {
                record: "DMARC",
                type: "TXT",
                name: "_dmarc",
                value: "v=DMARC1",
                status: "not_started",
              },
            ],
          })
        : json({ data: [{ id: "d1", name: "example.com", status: "verified" }] });
    const response = await request("/email/domains", ownerCookie);
    const body = (await response.json()) as {
      data: { name: string; records: { purpose: string }[] }[];
    };
    expect(body.data[0]?.name).toBe("example.com");
    expect(body.data[0]?.records.map((r) => r.purpose)).toEqual(["SPF", "DMARC"]);
  });
});

describe("sending with the saved key", () => {
  const message = { to: "reader@example.com", subject: "Hi", text: "Hello", idempotencyKey: "k-1" };
  const production = { ...testEnv, ENV: "production" };

  it("says email is not set up before a key is saved", async () => {
    await expect(emailFor(production, fakeResend()).send(message)).rejects.toThrow("not set up");
    expect(calls).toHaveLength(0);
  });

  it("sends through the gate with the decrypted key and the saved sender", async () => {
    await request("/email/resend-key", ownerCookie, "PUT", { apiKey: API_KEY });
    await request("", ownerCookie, "PATCH", {
      email: { fromName: "Kavya", fromAddress: "kavya@example.com" },
    });
    calls = [];
    resendAnswer = () => json({ id: "em_1" });
    await emailFor(production, fakeResend()).send(message);
    expect(calls).toEqual([
      { url: "https://api.resend.com/emails", authorization: `Bearer ${API_KEY}` },
    ]);
  });
});

describe("site design", () => {
  const read = async () =>
    ((await (await request("", ownerCookie)).json()) as { design: Record<string, unknown> }).design;

  it("starts with the defaults", async () => {
    expect(await read()).toEqual({
      readerTheme: "margin",
      theme: "paper",
      accent: "indigo",
      headings: "serif",
      tagline: "",
      showSignup: true,
      showTopics: true,
      showReadingTime: false,
    });
  });

  it("saves the fields that were sent and keeps the rest", async () => {
    await request("", ownerCookie, "PATCH", {
      design: { theme: "ledger", accent: "teal", tagline: "  Notes on money and cities  " },
    });
    await request("", ownerCookie, "PATCH", {
      design: { headings: "sans", showReadingTime: true },
    });
    expect(await read()).toEqual({
      readerTheme: "margin",
      theme: "ledger",
      accent: "teal",
      headings: "sans",
      tagline: "Notes on money and cities",
      showSignup: true,
      showTopics: true,
      showReadingTime: true,
    });
  });

  it("writes an activity entry that names the setting and not the value", async () => {
    await request("", ownerCookie, "PATCH", { design: { tagline: "A very particular tagline" } });
    const activity = JSON.stringify(await db().select().from(activityEntries));
    expect(activity).toContain("site.design");
    expect(activity).not.toContain("A very particular tagline");
  });

  it("refuses bad values and saves nothing", async () => {
    const cases: [unknown, string][] = [
      [{ design: { theme: "neon" } }, "design.theme"],
      [{ design: { accent: "#ff0000" } }, "design.accent"],
      [{ design: { headings: "mono" } }, "design.headings"],
      [{ design: { showSignup: "yes" } }, "design.showSignup"],
      [{ design: { tagline: "x".repeat(141) } }, "tagline"],
      [{ design: { tagline: "two\nlines" } }, "tagline"],
      [{ design: { surprise: 1 } }, ""],
    ];
    for (const [body, field] of cases) {
      const response = await request("", ownerCookie, "PATCH", body);
      expect(response.status, JSON.stringify(body)).toBe(400);
      const answer = (await response.json()) as { error: { field: string | null } };
      if (field) expect(answer.error.field).toBe(field);
    }
    expect((await read()).theme).toBe("paper");
  });

  it("falls back to the defaults when a saved value is damaged", async () => {
    await env.DB.prepare("INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)")
      .bind(
        "site.design",
        JSON.stringify({ theme: "gone", tagline: 5, showSignup: "no" }),
        Date.now(),
      )
      .run();
    expect((await read()).theme).toBe("paper");
    expect((await read()).tagline).toBe("");
    expect((await read()).showSignup).toBe(true);
  });

  it("is closed to an editor", async () => {
    const editor = await signIn("editor@example.com", "editor");
    const response = await request("", editor, "PATCH", { design: { theme: "column" } });
    expect(response.status).toBe(403);
    expect((await read()).theme).toBe("paper");
  });
});

describe("setup state", () => {
  const read = async () =>
    (await (await request("", ownerCookie)).json()) as {
      site: { name: string };
      setup: { completed: boolean };
    };

  it("starts as not done, with no name", async () => {
    const state = await read();
    expect(state.setup.completed).toBe(false);
    expect(state.site.name).toBe("");
  });

  it("saves the publication name, and the site shows it", async () => {
    const response = await request("", ownerCookie, "PATCH", { site: { name: "  Small Print " } });
    expect(response.status).toBe(200);
    expect((await read()).site.name).toBe("Small Print");
    expect((await siteInfo(testEnv)).siteName).toBe("Small Print");
  });

  it("refuses a bad name and keeps the old one", async () => {
    await request("", ownerCookie, "PATCH", { site: { name: "Small Print" } });
    for (const name of ["", "   ", "x".repeat(81), "Two\nlines"]) {
      const response = await request("", ownerCookie, "PATCH", { site: { name } });
      expect(response.status, JSON.stringify(name)).toBe(400);
      const answer = (await response.json()) as { error: { code: string; field: string | null } };
      expect(answer.error).toMatchObject({ code: "invalid_input", field: "name" });
    }
    expect((await read()).site.name).toBe("Small Print");
  });

  it("marks setup done, and never undoes it", async () => {
    expect((await request("", ownerCookie, "PATCH", { setup: { completed: true } })).status).toBe(
      200,
    );
    expect((await read()).setup.completed).toBe(true);
    for (const body of [
      { setup: { completed: false } },
      { setup: { completed: "yes" } },
      { setup: { other: 1 } },
    ]) {
      expect((await request("", ownerCookie, "PATCH", body)).status, JSON.stringify(body)).toBe(
        400,
      );
    }
    expect((await read()).setup.completed).toBe(true);
  });

  it("is closed to an editor", async () => {
    const editor = await signIn("editor@example.com", "editor");
    expect((await request("", editor, "PATCH", { setup: { completed: true } })).status).toBe(403);
    expect((await request("", editor, "PATCH", { site: { name: "Mine" } })).status).toBe(403);
    expect((await read()).setup.completed).toBe(false);
  });

  it("writes activity entries that name the setting and not the value", async () => {
    await request("", ownerCookie, "PATCH", { site: { name: "A Particular Name" } });
    const activity = JSON.stringify(await db().select().from(activityEntries));
    expect(activity).toContain("site.name");
    expect(activity).not.toContain("A Particular Name");
  });
});
