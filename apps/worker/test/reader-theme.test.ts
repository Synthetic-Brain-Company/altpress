import { env } from "cloudflare:test";
import { createAuth } from "@altpress/auth";
import {
  type Actor,
  AGENT_SCOPES,
  createAgentKey,
  readContentVersion,
  readSiteDesignForServer,
  saveSiteDesign,
} from "@altpress/core";
import { activityEntries, createDb, user } from "@altpress/db";
import { createTestOutbox } from "@altpress/email";
import { TOOL_NAMES } from "@altpress/mcp";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { resetDatabase } from "./migrate";

// The choice between Margin and Concrete (D-150): who can change it, what it does, what it writes.
const BASE_URL = "http://localhost:8787";
const AUTH_SECRET = "made-up-test-secret-that-is-long-enough-123456";
const MASTER_KEY = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
const testEnv = { ...env, SITE_URL: BASE_URL, BETTER_AUTH_SECRET: AUTH_SECRET, MASTER_KEY };
const db = () => createDb(env.DB);
const OWNER: Actor = { type: "user", id: "usr_00000000000000000000000a", role: "owner" };
const ctx = { waitUntil() {}, passThroughOnException() {} } as unknown as ExecutionContext;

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

const choose = (readerTheme: unknown, cookie: string) =>
  settings("PATCH", { cookie, body: { design: { readerTheme } } });
const preferences = async () =>
  (await createApp().request(`${BASE_URL}/preferences`, {}, testEnv)).text();

let ownerCookie: string;

beforeEach(async () => {
  await resetDatabase();
  ownerCookie = await signIn("owner@example.com", "owner");
});

describe("the reader theme setting", () => {
  it("is Margin for a new site and for a site that saved a design before there was a choice", async () => {
    expect((await readSiteDesignForServer(db())).readerTheme).toBe("margin");
    await env.DB.prepare("INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)")
      .bind("site.design", JSON.stringify({ theme: "ledger", accent: "teal" }), Date.now())
      .run();
    const design = await readSiteDesignForServer(db());
    expect(design.readerTheme).toBe("margin");
    expect(design.accent).toBe("teal");
    const read = (await (await settings("GET", { cookie: ownerCookie })).json()) as {
      design: { readerTheme: string; theme: string };
    };
    expect(read.design).toMatchObject({ readerTheme: "margin", theme: "ledger" });
  });

  it("is chosen by the owner, kept with the other design fields, and given back by GET", async () => {
    const answer = await choose("concrete", ownerCookie);
    expect(answer.status).toBe(200);
    expect(((await answer.json()) as { design: { readerTheme: string } }).design.readerTheme).toBe(
      "concrete",
    );
    await settings("PATCH", { cookie: ownerCookie, body: { design: { accent: "teal" } } });
    expect(await readSiteDesignForServer(db())).toMatchObject({
      readerTheme: "concrete",
      accent: "teal",
    });
    expect((await choose("margin", ownerCookie)).status).toBe(200);
    expect((await readSiteDesignForServer(db())).readerTheme).toBe("margin");
  });

  it("makes cached pages stale, so readers see the change within seconds, and writes the activity log", async () => {
    const before = await readContentVersion(db());
    await choose("concrete", ownerCookie);
    expect(await readContentVersion(db())).not.toBe(before);
    const entries = await db().select().from(activityEntries);
    const saved = entries.filter((entry) => entry.targetId === "site.design");
    expect(saved).toHaveLength(1);
    expect(saved[0]?.action).toBe("settings.updated");
    expect(saved[0]?.actorType).toBe("user");
    expect(JSON.stringify(saved)).not.toContain("concrete");
  });

  it("refuses a theme that does not exist, and saves nothing", async () => {
    for (const bad of ["paper", "neon", "", 3, null]) {
      const answer = await choose(bad, ownerCookie);
      expect(answer.status, String(bad)).toBe(400);
      expect(await answer.json()).toMatchObject({ error: { field: "design.readerTheme" } });
    }
    expect((await readSiteDesignForServer(db())).readerTheme).toBe("margin");
  });

  it("is checked again in core, so no other door can save a theme that does not exist", async () => {
    await expect(
      saveSiteDesign(db(), OWNER, { readerTheme: "neon" as never }),
    ).rejects.toMatchObject({ code: "invalid_input", field: "readerTheme" });
    expect((await readSiteDesignForServer(db())).readerTheme).toBe("margin");
  });

  it("does not change the older theme field, which the reader site does not use", async () => {
    await settings("PATCH", { cookie: ownerCookie, body: { design: { theme: "column" } } });
    expect(await readSiteDesignForServer(db())).toMatchObject({
      theme: "column",
      readerTheme: "margin",
    });
  });
});

describe("who can change the reader theme", () => {
  it("is the owner only: an editor, a visitor and a key are turned away and nothing is saved", async () => {
    const editor = await signIn("editor@example.com", "editor");
    const key = await createAgentKey(db(), OWNER, {
      name: "A key with every reading and writing scope",
      scopes: [...AGENT_SCOPES],
    });
    expect((await choose("concrete", editor)).status).toBe(403);
    expect((await choose("concrete", "")).status).toBe(401);
    const withKey = await settings("PATCH", {
      bearer: key.secret,
      body: { design: { readerTheme: "concrete" } },
    });
    expect(withKey.status).toBe(401);
    expect((await settings("GET", { bearer: key.secret })).status).toBe(401);
    expect((await readSiteDesignForServer(db())).readerTheme).toBe("margin");
    const entries = await db().select().from(activityEntries);
    expect(entries.filter((entry) => entry.targetId === "site.design")).toEqual([]);
  });

  it("has no tool in the MCP server that reads or changes the theme or any setting", async () => {
    const names = [...TOOL_NAMES];
    expect(names.length).toBeGreaterThan(0);
    expect(names.filter((name) => /theme|design|setting|appearance|look/i.test(name))).toEqual([]);
    const key = await createAgentKey(db(), OWNER, {
      name: "MCP key",
      scopes: ["posts:read", "drafts:write"],
    });
    const res = await createApp().request(
      `${BASE_URL}/mcp`,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
          host: "localhost:8787",
          authorization: `Bearer ${key.secret}`,
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
      },
      testEnv,
      ctx,
    );
    const text = await res.text();
    expect(text).not.toMatch(/readerTheme|"theme"|design/i);
    const asked = await createApp().request(
      `${BASE_URL}/mcp`,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
          host: "localhost:8787",
          authorization: `Bearer ${key.secret}`,
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 2,
          method: "tools/call",
          params: { name: "set_theme", arguments: { readerTheme: "concrete" } },
        }),
      },
      testEnv,
      ctx,
    );
    expect(await asked.text()).toMatch(/unknown|not found|error/i);
    expect((await readSiteDesignForServer(db())).readerTheme).toBe("margin");
  });
});

describe("the small pages follow the chosen theme", () => {
  it("draw in Margin by default, with its fonts and its header", async () => {
    const html = await preferences();
    expect(html).toContain('font-family:"Source Serif 4"');
    expect(html).not.toContain("Archivo");
    expect(html).toContain('<header class="site"><a class="name"');
  });

  it("draw in Concrete after the owner chooses it, with its fonts, header and black footer", async () => {
    await choose("concrete", ownerCookie);
    const html = await preferences();
    expect(html).toContain('font-family:"Archivo Black"');
    expect(html).not.toContain("Source Serif");
    expect(html).toContain('<header class="site"><div class="wrap">');
    expect(html).toContain('<footer class="site">');
    expect(html).toContain('<h1 class="title">Your email choices</h1>');
    expect(html).toContain('<form method="post" action="/preferences">');
    await choose("margin", ownerCookie);
    expect(await preferences()).toContain('font-family:"Source Serif 4"');
  });
});
