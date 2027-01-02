import { env } from "cloudflare:test";
import { createAuth } from "@altpress/auth";
import { createAgentKey } from "@altpress/core";
import { createDb, siteViews, user } from "@altpress/db";
import { createTestOutbox } from "@altpress/email";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { resetDatabase } from "./migrate";

const BASE_URL = "http://localhost:8787";
const AUTH_SECRET = "made-up-test-secret-that-is-long-enough-123456";
const FINGERPRINT = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
const MASTER_KEY = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
const OWNER_ID = "usr_00000000000000000000000a";
const owner = { type: "user", id: OWNER_ID, role: "owner" } as const;
const CHROME = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/120.0 Safari/537.36";
const IP = "203.0.113.7";
const testEnv = {
  ...env,
  ENV: "test",
  SITE_URL: BASE_URL,
  BETTER_AUTH_SECRET: AUTH_SECRET,
  FINGERPRINT_KEY: FINGERPRINT,
  MASTER_KEY,
} as unknown as Env;
const db = () => createDb(env.DB);
const app = createApp();

const VISIT = "0123456789abcdef";

function send(
  path: string,
  body: unknown,
  headers: Record<string, string> = {},
  environment: Env = testEnv,
) {
  return app.request(
    `${BASE_URL}${path}`,
    {
      method: "POST",
      body: typeof body === "string" ? body : JSON.stringify(body),
      headers: { "user-agent": CHROME, "cf-connecting-ip": IP, ...headers },
    },
    environment,
  );
}
const view = (
  extra: Record<string, unknown> = {},
  headers: Record<string, string> = {},
  environment: Env = testEnv,
) => send("/e/v", { i: VISIT, p: "/welcome", r: "", ...extra }, headers, environment);

const rows = () => db().select().from(siteViews);

beforeEach(async () => {
  await resetDatabase();
});

describe("POST /e/v (a page view)", () => {
  it("stores the page, the site it came from and the kind of device, and sets no cookie", async () => {
    const answer = await view({
      p: "/welcome/?utm_source=mail",
      r: "https://news.ycombinator.com/item?id=1",
    });
    expect(answer.status).toBe(204);
    expect(answer.headers.get("set-cookie")).toBeNull();
    expect(answer.headers.get("cache-control")).toBe("no-store");
    const [row] = await rows();
    expect(row).toMatchObject({
      id: VISIT,
      path: "/welcome",
      referrer: "news.ycombinator.com",
      device: "desktop",
    });
    expect(row?.visitor).toMatch(/^[A-Za-z0-9_-]{22}$/);
  });

  it("does not store the address or the browser name", async () => {
    await view();
    const text = JSON.stringify(await rows());
    expect(text).not.toContain(IP);
    expect(text).not.toContain("Chrome");
    expect(text).not.toContain("Mozilla");
  });

  it("gives the same visitor name to the same address and browser, and another to another address", async () => {
    await send("/e/v", { i: "aaaaaaaaaaaaaaaa", p: "/a" });
    await send("/e/v", { i: "bbbbbbbbbbbbbbbb", p: "/b" });
    await send("/e/v", { i: "cccccccccccccccc", p: "/c" }, { "cf-connecting-ip": "198.51.100.9" });
    const [one, two, three] = (await rows()).sort((a, b) => a.id.localeCompare(b.id));
    expect(one?.visitor).toBe(two?.visitor);
    expect(three?.visitor).not.toBe(one?.visitor);
  });

  it("counts a visit from the same site as direct", async () => {
    await view({ r: `${BASE_URL}/other-post` });
    expect((await rows())[0]?.referrer).toBeNull();
  });

  it("ignores what is not a reader's view, and still answers 204", async () => {
    const ignored: [string, Promise<Response> | Response][] = [
      ["a search robot", view({}, { "user-agent": "Mozilla/5.0 (compatible; Googlebot/2.1)" })],
      ["no browser name", view({}, { "user-agent": "" })],
      ["a bad body", send("/e/v", "not json")],
      ["a path in the dashboard", view({ p: "/admin/posts" })],
      ["a path that holds a token", view({ p: "/unsubscribe/abc" })],
      ["a bad visit name", view({ i: "short" })],
      ["a missing key", view({}, {}, { ...testEnv, FINGERPRINT_KEY: "" } as unknown as Env)],
    ];
    for (const [name, answer] of ignored) expect((await answer).status, name).toBe(204);
    expect(await rows()).toHaveLength(0);
  });

  it("ignores a data centre network on a real site, and lets a test site on this computer through", async () => {
    const DATA_CENTRE = { cf: { asn: 396982 } };
    const post = (url: string, environment: Env) =>
      app.request(
        new Request(url, {
          method: "POST",
          body: JSON.stringify({ i: VISIT, p: "/welcome", r: "" }),
          headers: { "user-agent": CHROME, "cf-connecting-ip": IP },
          ...DATA_CENTRE,
        }),
        {},
        environment,
      );
    const real = {
      ...testEnv,
      ENV: "production",
      SITE_URL: "https://example.org",
    } as unknown as Env;
    expect((await post("https://example.org/e/v", real)).status).toBe(204);
    // Even named "localhost", a site that is not a test site is a real one.
    expect((await post(`${BASE_URL}/e/v`, real)).status).toBe(204);
    expect(await rows()).toHaveLength(0);
    expect((await post(`${BASE_URL}/e/v`, testEnv)).status).toBe(204);
    expect(await rows()).toHaveLength(1);
  });

  it("refuses a body that is too big", async () => {
    const answer = await send("/e/v", JSON.stringify({ i: VISIT, p: "/a", r: "x".repeat(5000) }));
    expect(answer.status).toBe(413);
    expect(await rows()).toHaveLength(0);
  });

  it("counts a message that comes twice once", async () => {
    await view();
    await view();
    expect(await rows()).toHaveLength(1);
  });
});

describe("POST /e/p (a ping)", () => {
  it("adds the active seconds and how far down the reader got", async () => {
    await view();
    const answer = await send("/e/p", { i: VISIT, s: 42, d: 77 });
    expect(answer.status).toBe(204);
    expect(answer.headers.get("set-cookie")).toBeNull();
    expect((await rows())[0]).toMatchObject({ seconds: 42, depth: 77 });
  });

  it("ignores a ping with bad values or for a visit it does not know", async () => {
    await view();
    for (const body of [
      { i: VISIT, s: "many", d: 5 },
      { i: VISIT, s: -3, d: 5 },
      { i: "bad", s: 5, d: 5 },
      { i: "ffffffffffffffff", s: 5, d: 5 },
      "nope",
    ]) {
      expect((await send("/e/p", body)).status).toBe(204);
    }
    expect((await rows())[0]).toMatchObject({ seconds: 0, depth: 0 });
  });
});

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

const stats = (query: string, headers: Record<string, string>) =>
  app.request(`${BASE_URL}/api/v1/analytics/site${query}`, { headers }, testEnv);

describe("GET /api/v1/analytics/site", () => {
  it("gives the numbers to the owner and an editor", async () => {
    await view();
    await send("/e/p", { i: VISIT, s: 90, d: 95 });
    const cookie = await signIn("owner@example.test", "owner");
    const answer = await stats("?range=7d", { cookie });
    expect(answer.status).toBe(200);
    expect(answer.headers.get("cache-control")).toBe("no-store");
    const { data } = (await answer.json()) as {
      data: {
        range: string;
        totals: { visitors: number; views: number; minutes: number };
        pages: { path: string }[];
        days: unknown[];
      };
    };
    expect(data.range).toBe("7d");
    expect(data.days).toHaveLength(7);
    expect(data.totals).toMatchObject({ visitors: 1, views: 1 });
    expect(data.pages[0]?.path).toBe("/welcome");
    const editor = await signIn("editor@example.test", "editor");
    expect((await stats("", { cookie: editor })).status).toBe(200);
  });

  it("uses 30 days when no range is sent, and refuses a range it does not know", async () => {
    const cookie = await signIn("owner@example.test", "owner");
    const fallback = (await (await stats("", { cookie })).json()) as { data: { range: string } };
    expect(fallback.data.range).toBe("30d");
    const bad = await stats("?range=365d", { cookie });
    expect(bad.status).toBe(400);
    expect(await bad.json()).toMatchObject({ error: { code: "invalid_input", field: "range" } });
  });

  it("is not for an author, a signed-out visitor or an agent key", async () => {
    const author = await signIn("author@example.test", "author");
    expect((await stats("", { cookie: author })).status).toBe(403);
    expect((await stats("", {})).status).toBe(401);
    const key = await createAgentKey(db(), owner, {
      name: "Stats",
      scopes: ["stats:read", "posts:read"],
    });
    expect((await stats("", { authorization: `Bearer ${key.secret}` })).status).toBe(401);
  });
});
