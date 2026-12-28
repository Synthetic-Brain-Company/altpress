import { env } from "cloudflare:test";
import { createAuth } from "@altpress/auth";
import { type Actor, createAgentKey } from "@altpress/core";
import { activityEntries, agentRuns, createDb, eq, user } from "@altpress/db";
import { createTestOutbox } from "@altpress/email";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { resetDatabase } from "./migrate";

const BASE_URL = "http://localhost:8787";
const AUTH_SECRET = "made-up-test-secret-that-is-long-enough-123456";
const MASTER_KEY = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
const testEnv = { ...env, SITE_URL: BASE_URL, BETTER_AUTH_SECRET: AUTH_SECRET, MASTER_KEY };
const db = () => createDb(env.DB);
const owner: Actor = { type: "user", id: "usr_madeUpOwner", role: "owner" };

async function signIn(email: string, role: "owner" | "editor" | "author") {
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
  method: "GET" | "PATCH" | "POST" | "PUT" | "DELETE",
  init: { cookie?: string; bearer?: string; body?: unknown; path?: string } = {},
) {
  const headers: Record<string, string> = {};
  if (init.cookie) headers.cookie = init.cookie;
  if (init.bearer) headers.authorization = `Bearer ${init.bearer}`;
  if (init.body !== undefined) headers["content-type"] = "application/json";
  return createApp().request(
    `${BASE_URL}/api/v1/agents${init.path ?? ""}`,
    {
      method,
      headers,
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    },
    testEnv,
  );
}

let ownerCookie: string;
beforeEach(async () => {
  await resetDatabase();
  ownerCookie = await signIn("owner@example.com", "owner");
});

describe("GET /api/v1/agents", () => {
  it("shows each agent's cap, spend and state, and is never cached", async () => {
    const res = await request("GET", { cookie: ownerCookie });
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({
      allPaused: false,
      agents: [
        { agent: "research", paused: false, monthlyCapCents: 500, spentCents: 0, state: "ok" },
        { agent: "newsletter", paused: false, monthlyCapCents: 500, spentCents: 0, state: "ok" },
      ],
    });
  });

  it("shows what the runs of this month cost", async () => {
    await db().insert(agentRuns).values({
      agent: "research",
      status: "done",
      model: "@cf/openai/gpt-oss-20b",
      startedByType: "user",
      startedById: "usr_x",
      costMicros: 4_200_000,
    });
    const body = (await (await request("GET", { cookie: ownerCookie })).json()) as {
      agents: { agent: string; spentCents: number; state: string }[];
    };
    expect(body.agents[0]).toMatchObject({ agent: "research", spentCents: 420, state: "warning" });
  });
});

describe("PATCH /api/v1/agents", () => {
  it("turns the kill switch on and off", async () => {
    const on = await request("PATCH", { cookie: ownerCookie, body: { allPaused: true } });
    expect(on.status).toBe(200);
    expect(await on.json()).toMatchObject({
      allPaused: true,
      agents: [{ state: "paused" }, { state: "paused" }],
    });
    const off = await request("PATCH", { cookie: ownerCookie, body: { allPaused: false } });
    expect(await off.json()).toMatchObject({ allPaused: false });
  });

  it("changes one agent's switch and cap, and the other stays as it was", async () => {
    const res = await request("PATCH", {
      cookie: ownerCookie,
      body: { agents: { research: { paused: true, monthlyCapCents: 2500 } } },
    });
    expect(await res.json()).toMatchObject({
      agents: [
        { agent: "research", paused: true, monthlyCapCents: 2500 },
        { agent: "newsletter", paused: false, monthlyCapCents: 500 },
      ],
    });
    const again = await request("GET", { cookie: ownerCookie });
    expect(await again.json()).toMatchObject({ agents: [{ monthlyCapCents: 2500 }, {}] });
  });

  it("writes an activity entry", async () => {
    await request("PATCH", { cookie: ownerCookie, body: { allPaused: true } });
    const entries = await db()
      .select()
      .from(activityEntries)
      .where(eq(activityEntries.action, "agents.controls_changed"));
    expect(entries).toHaveLength(1);
  });

  it("refuses bad input with 400 and the usual error shape, and changes nothing", async () => {
    const bodies: [unknown, string | null][] = [
      [{ allPaused: "yes" }, "allPaused"],
      [{ agents: { research: { monthlyCapCents: -1 } } }, "agents.research.monthlyCapCents"],
      [{ agents: { research: { monthlyCapCents: 100_001 } } }, "agents.research.monthlyCapCents"],
      [{ agents: { research: { monthlyCapCents: 1.5 } } }, "agents.research.monthlyCapCents"],
      [{ agents: { sales: { paused: true } } }, "agents"],
      [{ agents: { research: { colour: "red" } } }, "agents.research"],
      [{ other: 1 }, null],
      ["text", null],
    ];
    for (const [body, field] of bodies) {
      const res = await request("PATCH", { cookie: ownerCookie, body });
      expect(res.status, JSON.stringify(body)).toBe(400);
      const json = (await res.json()) as {
        error: { code: string; message: string; field: string | null };
      };
      expect(json.error.code).toBe("invalid_input");
      expect(json.error.message.length).toBeGreaterThan(10);
      if (field !== null) expect(json.error.field).toBe(field);
    }
    const state = (await (await request("GET", { cookie: ownerCookie })).json()) as {
      allPaused: boolean;
    };
    expect(state.allPaused).toBe(false);
  });
});

describe("who may use it", () => {
  it("refuses a request with no sign-in", async () => {
    expect((await request("GET")).status).toBe(401);
    expect((await request("PATCH", { body: { allPaused: true } })).status).toBe(401);
  });

  it("refuses an editor and an author, with 403", async () => {
    for (const role of ["editor", "author"] as const) {
      const cookie = await signIn(`${role}@example.com`, role);
      expect((await request("GET", { cookie })).status, role).toBe(403);
      expect((await request("PATCH", { cookie, body: { allPaused: true } })).status, role).toBe(
        403,
      );
    }
    const state = (await (await request("GET", { cookie: ownerCookie })).json()) as {
      allPaused: boolean;
    };
    expect(state.allPaused).toBe(false);
  });

  it("refuses an agent key, whatever its scopes", async () => {
    const { secret } = await createAgentKey(db(), owner, {
      name: "Test key",
      scopes: ["posts:read", "drafts:write", "publish:request", "approvals:read"],
    });
    expect([401, 403]).toContain((await request("GET", { bearer: secret })).status);
    const patch = await request("PATCH", { bearer: secret, body: { allPaused: true } });
    expect([401, 403]).toContain(patch.status);
    const state = (await (await request("GET", { cookie: ownerCookie })).json()) as {
      allPaused: boolean;
    };
    expect(state.allPaused).toBe(false);
  });

  it("has no route that starts an agent", async () => {
    for (const path of ["/run", "/research", "/research/run", "/runs"]) {
      const res = await request("POST", { cookie: ownerCookie, path, body: {} });
      expect(res.status, path).toBeGreaterThanOrEqual(400);
    }
    expect(await db().select().from(agentRuns)).toHaveLength(0);
  });
});
