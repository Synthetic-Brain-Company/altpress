import { env } from "cloudflare:test";
import { SITE_SCRIPT_SOURCE } from "@altpress/analytics";
import { createAuth } from "@altpress/auth";
import {
  type Actor,
  createAgentKey,
  getSiteCode,
  readContentVersion,
  readSiteCodeForServer,
  saveSiteCode,
} from "@altpress/core";
import { activityEntries, createDb, user } from "@altpress/db";
import { createTestOutbox } from "@altpress/email";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { READER_HEADERS } from "../src/reader";
import { buildSiteCode, readerPageCode } from "../src/site-code";
import { resetDatabase } from "./migrate";

const BASE_URL = "http://localhost:8787";
const AUTH_SECRET = "made-up-test-secret-that-is-long-enough-123456";
const MASTER_KEY = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
const testEnv = { ...env, SITE_URL: BASE_URL, BETTER_AUTH_SECRET: AUTH_SECRET, MASTER_KEY };
const db = () => createDb(env.DB);
const OWNER: Actor = { type: "user", id: "usr_00000000000000000000000a", role: "owner" };
const EDITOR: Actor = { type: "user", id: "usr_00000000000000000000000b", role: "editor" };

const scriptSrc = (headers: Record<string, string>) =>
  (headers["content-security-policy"] ?? "").split("; ").find((d) => d.startsWith("script-src")) ??
  "";

/** The strict page: the strict headers, plus the one site stats script, named by its hash (D-171). */
const STRICT = {
  ...READER_HEADERS,
  "content-security-policy": `${READER_HEADERS["content-security-policy"]}; script-src ${SITE_SCRIPT_SOURCE}; connect-src 'self'`,
};

const EMPTY = { gaId: "", gtmId: "", head: "", bodyStart: "", bodyEnd: "" };
const SNIPPET = '<script src="https://chat.example.com/widget.js"></script>';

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

function settings(
  method: "GET" | "PATCH",
  init: { cookie?: string; bearer?: string; body?: unknown } = {},
) {
  const headers: Record<string, string> = {};
  if (init.cookie) headers.cookie = init.cookie;
  if (init.bearer) headers.authorization = `Bearer ${init.bearer}`;
  if (init.body !== undefined) headers["content-type"] = "application/json";
  return createApp().request(
    `${BASE_URL}/api/v1/settings`,
    { method, headers, body: init.body === undefined ? undefined : JSON.stringify(init.body) },
    testEnv,
  );
}

const csp = (headers: Record<string, string>) => headers["content-security-policy"] ?? "";

let ownerCookie: string;
let editorCookie: string;

beforeEach(async () => {
  await resetDatabase();
  ownerCookie = await signIn("owner@example.com", "owner");
  editorCookie = await signIn("editor@example.com", "editor");
});

describe("what a reader page gets", () => {
  it("is exactly the strict page when nothing is set", async () => {
    const built = await buildSiteCode(EMPTY);
    expect(built.parts).toEqual({ head: "", bodyStart: "", bodyEnd: "" });
    expect(built.headers).toEqual(STRICT);
    const page = await readerPageCode(db());
    expect(page.headers).toEqual(STRICT);
    expect(page.parts).toEqual({ head: "", bodyStart: "", bodyEnd: "" });
  });

  it("opens only a pinned start-up script and Google hosts for an Analytics ID", async () => {
    const built = await buildSiteCode({ ...EMPTY, gaId: "G-ABC123XYZ" });
    expect(built.parts.head).toContain("G-ABC123XYZ");
    expect(built.parts.head).toContain("https://www.googletagmanager.com/gtag/js?id=G-ABC123XYZ");
    expect(built.parts.bodyStart).toBe("");
    const policy = csp(built.headers);
    expect(policy.startsWith(READER_HEADERS["content-security-policy"] ?? "x")).toBe(true);
    const script = built.parts.head.replace(/^<script>/, "").replace(/<\/script>$/, "");
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(script));
    const hash = btoa(String.fromCharCode(...new Uint8Array(digest)));
    expect(policy).toContain(`script-src 'sha256-${hash}' 'strict-dynamic'`);
    expect(policy).toContain("connect-src https://*.google-analytics.com");
    expect(policy).not.toContain("script-src 'unsafe-inline'");
    expect(policy).not.toContain("frame-src");
    expect(policy).not.toContain("connect-src https:;");
  });

  it("adds the Tag Manager start-up script, the noscript frame and its hosts", async () => {
    const built = await buildSiteCode({ ...EMPTY, gtmId: "GTM-ABC123" });
    expect(built.parts.head).toContain("https://www.googletagmanager.com/gtm.js?id=");
    expect(built.parts.head).toContain('"GTM-ABC123"');
    expect(built.parts.bodyStart).toContain(
      'src="https://www.googletagmanager.com/ns.html?id=GTM-ABC123"',
    );
    expect(built.parts.bodyStart.startsWith("<noscript>")).toBe(true);
    const policy = csp(built.headers);
    expect(policy).toContain("'strict-dynamic'");
    expect(policy).toContain("frame-src https://www.googletagmanager.com");
    expect(policy).toContain("connect-src https:");
    expect(policy).not.toContain("script-src 'unsafe-inline'");
  });

  it("pins both start-up scripts when both IDs are set", async () => {
    const built = await buildSiteCode({ ...EMPTY, gaId: "G-ABC123XYZ", gtmId: "GTM-ABC123" });
    expect(built.parts.head.match(/<script>/g)).toHaveLength(2);
    // The two start-up scripts, and the site stats script (D-171).
    expect(csp(built.headers).match(/'sha256-/g)).toHaveLength(3);
    expect(csp(built.headers)).toContain(SITE_SCRIPT_SOURCE);
  });

  it("widens the policy only for the owner's own code, and puts it in the right place", async () => {
    for (const where of ["head", "bodyStart", "bodyEnd"] as const) {
      const built = await buildSiteCode({ ...EMPTY, [where]: SNIPPET });
      const policy = csp(built.headers);
      expect(policy).toContain("script-src 'unsafe-inline' https:");
      expect(policy).toContain("connect-src https:");
      expect(policy).toContain("frame-src https:");
      expect(built.parts[where]).toBe(SNIPPET);
      for (const other of ["head", "bodyStart", "bodyEnd"] as const) {
        if (other !== where) expect(built.parts[other]).toBe("");
      }
    }
  });

  it("puts the owner's code after Google's, keeps the other headers, and never loosens frames", async () => {
    const built = await buildSiteCode({
      ...EMPTY,
      gtmId: "GTM-ABC123",
      head: "<meta name=a content=b>",
      bodyStart: "<p>x</p>",
    });
    expect(built.parts.head.endsWith("<meta name=a content=b>")).toBe(true);
    expect(built.parts.bodyStart.endsWith("<p>x</p>")).toBe(true);
    expect(built.parts.bodyStart.startsWith("<noscript>")).toBe(true);
    for (const [name, value] of Object.entries(READER_HEADERS)) {
      if (name !== "content-security-policy") expect(built.headers[name]).toBe(value);
    }
    expect(csp(built.headers)).toContain("frame-ancestors 'none'");
    expect(csp(built.headers)).toContain("form-action 'self'");
  });

  it("reads the saved Google Analytics ID", async () => {
    await saveSiteCode(db(), OWNER, { gaId: "G-ABC123XYZ" });
    const page = await readerPageCode(db());
    expect(page.parts.head).toContain("G-ABC123XYZ");
    expect(csp(page.headers)).toContain("'strict-dynamic'");
    expect(scriptSrc(page.headers)).not.toContain("'unsafe-inline'");
  });

  // D-146: values saved before launch stay in the database, and no reader page uses them.
  it("ignores a saved Tag Manager ID and saved code, and keeps them stored", async () => {
    const saved = {
      gaId: "G-ABC123XYZ",
      gtmId: "GTM-ABC123",
      head: "<meta name=a content=b>",
      bodyStart: "<div id=start></div>",
      bodyEnd: SNIPPET,
    };
    await env.DB.prepare("INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)")
      .bind("site.code", JSON.stringify(saved), Date.now())
      .run();
    const page = await readerPageCode(db());
    const everything = JSON.stringify(page);
    for (const gone of [
      "GTM-ABC123",
      "gtm.js",
      "ns.html",
      "<meta name=a",
      "id=start",
      "chat.example",
    ])
      expect(everything).not.toContain(gone);
    expect(page.parts.bodyStart).toBe("");
    expect(page.parts.bodyEnd).toBe("");
    // The Analytics ID still works, with the narrow policy.
    expect(page.parts.head).toContain("G-ABC123XYZ");
    expect(scriptSrc(page.headers)).not.toContain("'unsafe-inline'");
    expect(scriptSrc(page.headers)).not.toContain("https:");
    expect(scriptSrc(page.headers)).toContain("'strict-dynamic'");
    expect(csp(page.headers)).not.toContain("frame-src");
    expect(csp(page.headers).split("; ")).not.toContain("connect-src https:");
    // Nothing was deleted.
    expect(await readSiteCodeForServer(db())).toEqual(saved);
    expect(await getSiteCode(db(), OWNER)).toEqual(saved);
  });

  it("gives exactly the strict page when only switched off values are saved", async () => {
    await env.DB.prepare("INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)")
      .bind(
        "site.code",
        JSON.stringify({ ...EMPTY, gtmId: "GTM-ABC123", head: SNIPPET }),
        Date.now(),
      )
      .run();
    const page = await readerPageCode(db());
    expect(page.headers).toEqual(STRICT);
    expect(page.parts).toEqual({ head: "", bodyStart: "", bodyEnd: "" });
  });

  it("falls back to the strict page when the saved value is damaged", async () => {
    await env.DB.prepare("INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)")
      .bind("site.code", JSON.stringify({ gaId: 5, gtmId: "<script>", head: 3 }), Date.now())
      .run();
    expect(await readSiteCodeForServer(db())).toEqual(EMPTY);
    const page = await readerPageCode(db());
    expect(page.headers).toEqual(STRICT);
  });
});

describe("saving the site code", () => {
  it("starts empty, saves part of it and keeps the rest", async () => {
    expect(await getSiteCode(db(), OWNER)).toEqual(EMPTY);
    await saveSiteCode(db(), OWNER, { gaId: "G-ABC123XYZ" });
    const next = await saveSiteCode(db(), OWNER, { head: SNIPPET });
    expect(next).toEqual({ ...EMPTY, gaId: "G-ABC123XYZ", head: SNIPPET });
    expect(await getSiteCode(db(), OWNER)).toEqual(next);
    const cleared = await saveSiteCode(db(), OWNER, { head: "" });
    expect(cleared).toEqual({ ...EMPTY, gaId: "G-ABC123XYZ" });
  });

  it("trims the text it is given", async () => {
    const saved = await saveSiteCode(db(), OWNER, {
      gaId: " G-ABC123XYZ ",
      head: `\n ${SNIPPET} \n`,
    });
    expect(saved.gaId).toBe("G-ABC123XYZ");
    expect(saved.head).toBe(SNIPPET);
  });

  it("refuses bad IDs and names the field", async () => {
    for (const [field, value] of [
      ["gaId", "UA-12345-1"],
      ["gaId", "g-abc123xyz"],
      ["gaId", "G-AB"],
      ["gaId", "G-ABCDEFGHIJKLM"],
      ["gaId", 'G-ABC12"><script>'],
      ["gaId", "G-ABC"],
      ["gtmId", "GTM-ABC"],
      ["gtmId", "GTM-AB"],
      ["gtmId", "GTM-ABCDEFGHIJK"],
      ["gtmId", "gtm-abc123"],
      ["gtmId", "G-ABC123XYZ"],
    ] as const) {
      await expect(saveSiteCode(db(), OWNER, { [field]: value })).rejects.toMatchObject({
        code: "invalid_input",
        field,
      });
    }
    expect(await getSiteCode(db(), OWNER)).toEqual(EMPTY);
  });

  it("accepts the edges of the limits", async () => {
    const saved = await saveSiteCode(db(), OWNER, {
      gaId: "G-ABCD",
      gtmId: "GTM-ABCDEFGHIJ",
      head: "a".repeat(10_000),
    });
    expect(saved.head).toHaveLength(10_000);
    expect(saved.gaId).toBe("G-ABCD");
    expect(saved.gtmId).toBe("GTM-ABCDEFGHIJ");
    expect((await saveSiteCode(db(), OWNER, { gaId: "G-ABCDEFGHIJKL" })).gaId).toBe(
      "G-ABCDEFGHIJKL",
    );
  });

  it("refuses code that is too long or holds a null character", async () => {
    for (const field of ["head", "bodyStart", "bodyEnd"] as const) {
      await expect(
        saveSiteCode(db(), OWNER, { [field]: "a".repeat(10_001) }),
      ).rejects.toMatchObject({ code: "invalid_input", field });
      await expect(saveSiteCode(db(), OWNER, { [field]: "a\u0000b" })).rejects.toMatchObject({
        code: "invalid_input",
        field,
      });
    }
  });

  it("is for the owner, and only for a person", async () => {
    await expect(getSiteCode(db(), EDITOR)).rejects.toMatchObject({ code: "not_allowed" });
    await expect(saveSiteCode(db(), EDITOR, { head: SNIPPET })).rejects.toMatchObject({
      code: "not_allowed",
    });
    const agent: Actor = {
      type: "agent_key",
      id: "key_00000000000000000000000a",
      scopes: ["posts:read"],
    };
    await expect(saveSiteCode(db(), agent, { head: SNIPPET })).rejects.toMatchObject({
      code: "not_allowed",
    });
    expect(await getSiteCode(db(), OWNER)).toEqual(EMPTY);
  });

  it("writes an activity entry that holds no code and no ID, and bumps the content version", async () => {
    const before = await readContentVersion(db());
    await saveSiteCode(db(), OWNER, { gaId: "G-ABC123XYZ", head: SNIPPET });
    expect(await readContentVersion(db())).not.toBe(before);
    const entries = await db().select().from(activityEntries);
    const mine = entries.filter((entry) => entry.targetId === "site.code");
    expect(mine.length).toBeGreaterThan(0);
    const text = JSON.stringify(mine);
    expect(text).not.toContain("chat.example.com");
    expect(text).not.toContain("G-ABC123XYZ");
  });
});

describe("the settings route", () => {
  it("answers the owner with siteCode and saves a change", async () => {
    const first = await settings("GET", { cookie: ownerCookie });
    expect(first.status).toBe(200);
    expect(((await first.json()) as { siteCode: unknown }).siteCode).toEqual(EMPTY);
    const saved = await settings("PATCH", {
      cookie: ownerCookie,
      body: { siteCode: { gaId: "G-ABC123XYZ" } },
    });
    expect(saved.status).toBe(200);
    expect(((await saved.json()) as { siteCode: unknown }).siteCode).toEqual({
      ...EMPTY,
      gaId: "G-ABC123XYZ",
    });
    expect(await readSiteCodeForServer(db())).toMatchObject({ gaId: "G-ABC123XYZ" });
  });

  // D-146
  it("refuses Tag Manager and code boxes with a plain message, and saves nothing", async () => {
    for (const [field, value] of [
      ["gtmId", "GTM-ABC123"],
      ["head", SNIPPET],
      ["bodyStart", "<b>x</b>"],
      ["bodyEnd", SNIPPET],
    ] as const) {
      const refused = await settings("PATCH", {
        cookie: ownerCookie,
        // The Analytics ID in the same request must not be saved either.
        body: { siteCode: { gaId: "G-ABC123XYZ", [field]: value } },
      });
      expect(refused.status).toBe(400);
      const body = (await refused.json()) as {
        error: { code: string; message: string; field: string };
      };
      expect(body.error.code).toBe("invalid_input");
      expect(body.error.field).toBe(field);
      expect(body.error.message).toContain("switched off");
      expect(body.error.message).toContain("Google Analytics ID");
    }
    expect(await readSiteCodeForServer(db())).toEqual(EMPTY);
  });

  it("ignores empty values for the switched off fields and keeps what is stored", async () => {
    const stored = { ...EMPTY, gtmId: "GTM-ABC123", head: SNIPPET };
    await env.DB.prepare("INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)")
      .bind("site.code", JSON.stringify(stored), Date.now())
      .run();
    const res = await settings("PATCH", {
      cookie: ownerCookie,
      body: {
        siteCode: { gaId: "G-ABC123XYZ", gtmId: "", head: "", bodyStart: "  ", bodyEnd: "" },
      },
    });
    expect(res.status).toBe(200);
    expect(await readSiteCodeForServer(db())).toEqual({ ...stored, gaId: "G-ABC123XYZ" });
  });

  it("still lets the owner read the stored values", async () => {
    await env.DB.prepare("INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)")
      .bind("site.code", JSON.stringify({ ...EMPTY, gtmId: "GTM-ABC123" }), Date.now())
      .run();
    const res = await settings("GET", { cookie: ownerCookie });
    expect(((await res.json()) as { siteCode: { gtmId: string } }).siteCode.gtmId).toBe(
      "GTM-ABC123",
    );
  });

  it("answers 400 with the field for a bad ID, and for an unknown field", async () => {
    const bad = await settings("PATCH", {
      cookie: ownerCookie,
      body: { siteCode: { gaId: "nope" } },
    });
    expect(bad.status).toBe(400);
    expect(await bad.json()).toMatchObject({ error: { code: "invalid_input", field: "gaId" } });
    const odd = await settings("PATCH", {
      cookie: ownerCookie,
      body: { siteCode: { script: "x" } },
    });
    expect(odd.status).toBe(400);
    expect(await readSiteCodeForServer(db())).toEqual(EMPTY);
  });

  it("turns away an editor, a key and a visitor", async () => {
    const key = await createAgentKey(db(), OWNER, { name: "A key", scopes: ["posts:read"] });
    const body = { siteCode: { head: SNIPPET } };
    expect((await settings("PATCH", { cookie: editorCookie, body })).status).toBe(403);
    expect((await settings("PATCH", { bearer: key.secret, body })).status).toBe(401);
    expect((await settings("PATCH", { body })).status).toBe(401);
    expect((await settings("GET", { cookie: editorCookie })).status).toBe(403);
    expect((await settings("GET", { bearer: key.secret })).status).toBe(401);
    expect(await readSiteCodeForServer(db())).toEqual(EMPTY);
  });
});

describe("where the code is wired in", () => {
  const files: Record<string, string> = {
    ...(import.meta.glob("../src/pages/**/*.astro", {
      query: "?raw",
      import: "default",
      eager: true,
    }) as Record<string, string>),
    ...(import.meta.glob("../src/layouts/Reader.astro", {
      query: "?raw",
      import: "default",
      eager: true,
    }) as Record<string, string>),
    ...(import.meta.glob("../src/*.ts", {
      query: "?raw",
      import: "default",
      eager: true,
    }) as Record<string, string>),
  };

  const readerPages = Object.entries(files).filter(
    ([name]) => name.includes("/pages/") && !name.includes("/admin/"),
  );

  it("has the five reader pages, and each builds its headers from the saved code", () => {
    expect(readerPages.map(([name]) => name.replace("../src/pages/", "")).sort()).toEqual([
      "[slug].astro",
      "category/[slug].astro",
      "index.astro",
      "search.astro",
      "tag/[slug].astro",
    ]);
    for (const [name, text] of readerPages) {
      expect(text, name).toContain("await readerPageCode(db)");
      expect(text, name).toContain("Object.entries(siteCode.headers)");
      expect(text.match(/<Reader\b/g)?.length, name).toBe(
        text.match(/code=\{siteCode\.parts\}/g)?.length,
      );
    }
  });

  it("puts each part in its place in the layout", () => {
    const layout = files["../src/layouts/Reader.astro"] ?? "";
    const at = (needle: string) => layout.indexOf(needle);
    expect(at("set:html={code.head}")).toBeGreaterThan(at("</style>"));
    expect(at("set:html={code.head}")).toBeLessThan(at("</head>"));
    expect(at("set:html={code.bodyStart}")).toBeGreaterThan(at("<body>"));
    expect(at("set:html={code.bodyStart}")).toBeLessThan(at("<slot />"));
    expect(at("set:html={code.bodyEnd}")).toBeGreaterThan(at("<slot />"));
    expect(at("set:html={code.bodyEnd}")).toBeLessThan(at("</body>"));
  });

  it("never puts the code in the admin page, and leaves other pages and routes on the strict headers", () => {
    const admin = Object.entries(files).filter(([name]) => name.includes("/admin/"));
    expect(admin.length).toBeGreaterThan(0);
    for (const [name, text] of Object.entries(files)) {
      // The admin page is in /pages/ but must not use the code, so it is checked, not skipped.
      const own = ["Reader.astro", "/reader.ts", "/site-code.ts", "/settings-routes.ts"];
      const readerPage = name.includes("/pages/") && !name.includes("/admin/");
      if (readerPage || own.some((part) => name.endsWith(part))) continue;
      expect(text, name).not.toContain("readerPageCode");
      expect(text, name).not.toContain("siteCode");
    }
  });
});
