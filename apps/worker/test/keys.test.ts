import { env } from "cloudflare:test";
import { createAuth } from "@altpress/auth";
import {
  type Actor,
  authenticateAgentKey,
  createAgentKey,
  decide,
  listAgentKeys,
} from "@altpress/core";
import { activityEntries, agentKeys, createDb, eq, user } from "@altpress/db";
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
  init: { cookie?: string; bearer?: string; method?: string; body?: unknown } = {},
) {
  const headers: Record<string, string> = {};
  if (init.cookie) headers.cookie = init.cookie;
  if (init.bearer) headers.authorization = `Bearer ${init.bearer}`;
  if (init.body !== undefined) headers["content-type"] = "application/json";
  return createApp().request(
    `${BASE_URL}/api/v1${path}`,
    {
      method: init.method ?? "GET",
      headers,
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    },
    testEnv,
  );
}

type Made = { id: string; secret: string; name: string; lastFour: string; scopes: string[] };
const make = async (
  cookie: string,
  body: unknown = { name: "Claude desktop", scopes: ["posts:read"] },
) => request("/keys", { cookie, method: "POST", body });

let ownerCookie: string;

beforeEach(async () => {
  await resetDatabase();
  ownerCookie = await signIn("owner@example.com", "owner");
});

describe("making a key", () => {
  it("shows the secret once and stores only its hash", async () => {
    const response = await make(ownerCookie, {
      name: "  Claude desktop ",
      scopes: ["posts:read", "drafts:write", "posts:read"],
    });
    expect(response.status).toBe(201);
    expect(response.headers.get("cache-control")).toBe("no-store");
    const made = (await response.json()) as Made;
    expect(made.secret).toMatch(/^ap_[0-9A-Za-z]{40}$/);
    expect(made.name).toBe("Claude desktop");
    expect(made.scopes).toEqual(["posts:read", "drafts:write"]);
    expect(made.lastFour).toBe(made.secret.slice(-4));
    expect(made.id).toMatch(/^key_[0-9A-Za-z]{24}$/);

    const [row] = await db().select().from(agentKeys);
    expect(JSON.stringify(row)).not.toContain(made.secret);
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(made.secret));
    const hex = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
    expect(row?.keyHash).toBe(hex);
    expect(row?.createdBy).not.toBe("");
  });

  it("never shows the secret again", async () => {
    const made = (await (await make(ownerCookie)).json()) as Made;
    const list = JSON.stringify(await (await request("/keys", { cookie: ownerCookie })).json());
    expect(list).not.toContain(made.secret);
    expect(list).not.toContain("secret");
    expect(list).toContain(made.lastFour);
    const activity = JSON.stringify(await db().select().from(activityEntries));
    expect(activity).not.toContain(made.secret);
    expect(activity).toContain("key.created");
  });

  it("makes a different secret each time", async () => {
    const one = (await (await make(ownerCookie)).json()) as Made;
    const two = (await (await make(ownerCookie)).json()) as Made;
    expect(one.secret).not.toBe(two.secret);
  });

  it("refuses bad input and makes nothing", async () => {
    const cases: [unknown, string][] = [
      [{ name: "", scopes: ["posts:read"] }, "name"],
      [{ name: "   ", scopes: ["posts:read"] }, "name"],
      [{ name: "x".repeat(61), scopes: ["posts:read"] }, "name"],
      [{ name: "Two\nlines", scopes: ["posts:read"] }, "name"],
      [{ name: "Key", scopes: [] }, "scopes"],
      [{ name: "Key", scopes: ["posts:delete"] }, "scopes.0"],
      [{ name: "Key", scopes: ["publish"] }, "scopes.0"],
      [{ name: "Key", scopes: ["posts:read"], expiresAt: "tomorrow" }, "expiresAt"],
      [{ name: "Key", scopes: ["posts:read"], expiresAt: "2020-01-01T00:00:00Z" }, "expiresAt"],
      [{ name: "Key", scopes: ["posts:read"], role: "owner" }, ""],
    ];
    for (const [body, field] of cases) {
      const response = await make(ownerCookie, body);
      expect(response.status, JSON.stringify(body)).toBe(400);
      const answer = (await response.json()) as { error: { code: string; field: string | null } };
      expect(answer.error.code).toBe("invalid_input");
      if (field) expect(answer.error.field).toBe(field);
    }
    expect(await db().select().from(agentKeys)).toHaveLength(0);
  });

  it("keeps an end date", async () => {
    const end = new Date(Date.now() + 86_400_000).toISOString();
    const made = (await (
      await make(ownerCookie, { name: "Short", scopes: ["stats:read"], expiresAt: end })
    ).json()) as {
      expiresAt: string;
    };
    expect(made.expiresAt).toBe(end);
  });
});

describe("who may manage keys", () => {
  it("asks a visitor to sign in", async () => {
    for (const [path, method] of [
      ["/keys", "GET"],
      ["/keys", "POST"],
      ["/keys/key_x", "DELETE"],
    ] as const) {
      const response = await request(path, { method, body: method === "POST" ? {} : undefined });
      expect(response.status, `${method} ${path}`).toBe(401);
    }
  });

  it("refuses an editor", async () => {
    const editor = await signIn("editor@example.com", "editor");
    const made = (await (await make(ownerCookie)).json()) as Made;
    expect((await request("/keys", { cookie: editor })).status).toBe(403);
    expect((await make(editor)).status).toBe(403);
    expect((await request(`/keys/${made.id}`, { cookie: editor, method: "DELETE" })).status).toBe(
      403,
    );
    expect(await db().select().from(agentKeys)).toHaveLength(1);
  });

  it("refuses an agent key, whatever its scopes", async () => {
    const made = (await (
      await make(ownerCookie, {
        name: "All",
        scopes: [
          "posts:read",
          "drafts:write",
          "publish:request",
          "send:request",
          "subscribers:read",
          "stats:read",
          "approvals:read",
          "media:write",
          "subscribers:count",
        ],
      })
    ).json()) as Made;
    for (const [path, method] of [
      ["/keys", "GET"],
      ["/keys", "POST"],
      [`/keys/${made.id}`, "DELETE"],
      ["/settings", "GET"],
      ["/settings/email/domains", "GET"],
    ] as const) {
      const response = await request(path, {
        bearer: made.secret,
        method,
        body: method === "POST" ? { name: "Copy", scopes: ["posts:read"] } : undefined,
      });
      expect(response.status, `${method} ${path}`).toBe(401);
    }
    expect(await db().select().from(agentKeys)).toHaveLength(1);
  });

  it("will not let the service layer make a key for an agent key or the system", async () => {
    const asKey: Actor = { type: "agent_key", id: "key_x", scopes: ["posts:read"] };
    await expect(
      createAgentKey(db(), asKey, { name: "Copy", scopes: ["posts:read"] }),
    ).rejects.toThrow();
    await expect(
      createAgentKey(db(), { type: "system" }, { name: "Copy", scopes: ["posts:read"] }),
    ).rejects.toThrow();
    await expect(listAgentKeys(db(), asKey)).rejects.toThrow();
  });
});

describe("revoking a key", () => {
  it("stops the key at once and writes an activity entry", async () => {
    const made = (await (await make(ownerCookie)).json()) as Made;
    expect(await authenticateAgentKey(db(), made.secret)).not.toBeNull();
    const response = await request(`/keys/${made.id}`, { cookie: ownerCookie, method: "DELETE" });
    expect(response.status).toBe(204);
    expect(await authenticateAgentKey(db(), made.secret)).toBeNull();
    const list = (await (await request("/keys", { cookie: ownerCookie })).json()) as {
      data: unknown[];
    };
    expect(list.data).toHaveLength(0);
    expect(JSON.stringify(await db().select().from(activityEntries))).toContain("key.revoked");
    // The row stays, so the log still points at something.
    expect(await db().select().from(agentKeys)).toHaveLength(1);
  });

  it("answers 404 for an unknown key and for one already revoked", async () => {
    const made = (await (await make(ownerCookie)).json()) as Made;
    expect(
      (await request("/keys/key_doesNotExist", { cookie: ownerCookie, method: "DELETE" })).status,
    ).toBe(404);
    await request(`/keys/${made.id}`, { cookie: ownerCookie, method: "DELETE" });
    expect(
      (await request(`/keys/${made.id}`, { cookie: ownerCookie, method: "DELETE" })).status,
    ).toBe(404);
  });
});

describe("using a key", () => {
  const issue = async (scopes: string[], expiresAt: Date | null = null, now = new Date()) =>
    createAgentKey(db(), owner, { name: "Test key", scopes, expiresAt }, now);

  it("gives the key's own scopes and no more", async () => {
    const { key, secret } = await issue(["posts:read", "drafts:write"]);
    const actor = await authenticateAgentKey(db(), secret);
    expect(actor).toEqual({
      type: "agent_key",
      id: key.id,
      scopes: ["posts:read", "drafts:write"],
    });
  });

  it("never lets a key publish, send or manage keys, even with every scope", async () => {
    const { secret } = await issue([
      "posts:read",
      "drafts:write",
      "media:write",
      "publish:request",
      "send:request",
      "subscribers:count",
      "subscribers:read",
      "stats:read",
      "approvals:read",
    ]);
    const actor = (await authenticateAgentKey(db(), secret)) as Actor;
    expect(decide(actor, "posts.publish")).toBe("needs_approval");
    expect(decide(actor, "issues.send")).toBe("needs_approval");
    for (const action of [
      "keys.manage",
      "settings.manage",
      "approvals.decide",
      "exports.create",
    ] as const) {
      expect(decide(actor, action), action).toBe("deny");
    }
  });

  it("refuses unknown, malformed and wrong secrets the same way", async () => {
    const { secret } = await issue(["posts:read"]);
    const wrong = `${secret.slice(0, -1)}${secret.endsWith("a") ? "b" : "a"}`;
    for (const bad of [
      "",
      "ap_",
      "ap_nothing",
      wrong,
      secret.replace("ap_", "xx_"),
      `ap_${"z".repeat(500)}`,
    ]) {
      expect(await authenticateAgentKey(db(), bad), bad.slice(0, 12)).toBeNull();
    }
  });

  it("refuses a key past its end date", async () => {
    const now = new Date("2026-12-01T00:00:00Z");
    const { secret } = await issue(["posts:read"], new Date("2026-12-02T00:00:00Z"), now);
    expect(
      await authenticateAgentKey(db(), secret, new Date("2026-12-01T12:00:00Z")),
    ).not.toBeNull();
    expect(await authenticateAgentKey(db(), secret, new Date("2026-12-02T00:00:00Z"))).toBeNull();
    expect(await authenticateAgentKey(db(), secret, new Date("2027-01-01T00:00:00Z"))).toBeNull();
  });

  it("records when it was last used, at most once a minute", async () => {
    const { key, secret } = await issue(["posts:read"]);
    const lastUsed = async () =>
      (await db().select().from(agentKeys).where(eq(agentKeys.id, key.id)))[0]?.lastUsedAt;
    expect(await lastUsed()).toBeNull();
    const first = new Date("2026-12-10T10:00:00Z");
    await authenticateAgentKey(db(), secret, first);
    expect((await lastUsed())?.getTime()).toBe(first.getTime());
    await authenticateAgentKey(db(), secret, new Date("2026-12-10T10:00:30Z"));
    expect((await lastUsed())?.getTime()).toBe(first.getTime());
    const later = new Date("2026-12-10T10:02:00Z");
    await authenticateAgentKey(db(), secret, later);
    expect((await lastUsed())?.getTime()).toBe(later.getTime());
  });

  it("does not record use for a refused key", async () => {
    const { key, secret } = await issue(["posts:read"]);
    await db().update(agentKeys).set({ revokedAt: new Date() }).where(eq(agentKeys.id, key.id));
    await authenticateAgentKey(db(), secret);
    expect((await db().select().from(agentKeys))[0]?.lastUsedAt).toBeNull();
  });
});

describe("the service layer on its own", () => {
  it("refuses a scope that does not exist, even without the route in front", async () => {
    for (const scopes of [["posts:delete"], ["posts:read", "publish"], []]) {
      await expect(createAgentKey(db(), owner, { name: "Key", scopes })).rejects.toMatchObject({
        code: "invalid_input",
        field: "scopes",
      });
    }
    expect(await db().select().from(agentKeys)).toHaveLength(0);
  });
});
