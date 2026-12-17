import { env } from "cloudflare:test";
import { createAuth } from "@altpress/auth";
import { type Actor, createAgentKey, listActivity } from "@altpress/core";
import { activityEntries, createDb, user } from "@altpress/db";
import { createTestOutbox } from "@altpress/email";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { resetDatabase } from "./migrate";

const BASE_URL = "http://localhost:8787";
const AUTH_SECRET = "made-up-test-secret-that-is-long-enough-123456";
const MASTER_KEY = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
const testEnv = { ...env, SITE_URL: BASE_URL, BETTER_AUTH_SECRET: AUTH_SECRET, MASTER_KEY };
const db = () => createDb(env.DB);
const DAY = 86_400_000;

const owner: Actor = { type: "user", id: "usr_00000000000000000000000a", role: "owner" };
const editor: Actor = { type: "user", id: "usr_00000000000000000000000b", role: "editor" };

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

function request(path: string, init: { cookie?: string; bearer?: string } = {}) {
  const headers: Record<string, string> = {};
  if (init.cookie) headers.cookie = init.cookie;
  if (init.bearer) headers.authorization = `Bearer ${init.bearer}`;
  return createApp().request(`${BASE_URL}/api/v1${path}`, { headers }, testEnv);
}

async function refusal(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    return error as { code: string; field: string | null };
  }
  throw new Error("Expected a refusal.");
}

/** Adds entries with set times, so the tests do not depend on the clock. */
async function seed() {
  const now = Date.now();
  await db()
    .insert(activityEntries)
    .values([
      { actorType: "system", action: "keyboard.used", at: new Date(now - 1500) },
      {
        actorType: "user",
        actorId: owner.type === "user" ? owner.id : "",
        action: "settings.updated",
        at: new Date(now - 1000),
      },
      {
        actorType: "agent_key",
        actorId: "key_gone",
        action: "post.draft_created",
        at: new Date(now - 2000),
      },
      { actorType: "system", action: "secret.saved", at: new Date(now - 3 * DAY) },
      {
        actorType: "user",
        actorId: "usr_nobodyKnowsMe",
        action: "key.created",
        at: new Date(now - 20 * DAY),
      },
      {
        actorType: "user",
        actorId: owner.type === "user" ? owner.id : "",
        action: "post.draft_created",
        at: new Date(now - 200 * DAY),
      },
    ]);
}

beforeEach(async () => {
  await resetDatabase();
  await db().insert(user).values({
    id: "usr_00000000000000000000000a",
    name: "Kavya Menon",
    email: "kavya@example.com",
    emailVerified: true,
    role: "owner",
  });
});

describe("filtering the log", () => {
  it("filters by who did it", async () => {
    await seed();
    const by = async (who: string) =>
      (await listActivity(db(), owner, { who })).items.map((item) => item.action).sort();
    expect(await by("user")).toEqual(["key.created", "post.draft_created", "settings.updated"]);
    expect(await by("agent_key")).toEqual(["post.draft_created"]);
    expect(await by("system")).toEqual(["keyboard.used", "secret.saved"]);
  });

  it("filters by kind, which is the first word of the action", async () => {
    await seed();
    const by = async (kind: string) => (await listActivity(db(), owner, { kind })).items.length;
    expect(await by("post")).toBe(2);
    expect(await by("key")).toBe(1);
    expect(await by("settings")).toBe(1);
    expect(await by("nothing")).toBe(0);
  });

  it("filters by the last 1, 7, 30 or 365 days", async () => {
    await seed();
    const by = async (days: number) => (await listActivity(db(), owner, { days })).items.length;
    expect(await by(1)).toBe(3);
    expect(await by(7)).toBe(4);
    expect(await by(30)).toBe(5);
    expect(await by(365)).toBe(6);
  });

  it("keeps the filters while paging", async () => {
    await seed();
    const first = await listActivity(db(), owner, { kind: "post", limit: 1 });
    expect(first.items).toHaveLength(1);
    expect(first.nextCursor).not.toBeNull();
    const second = await listActivity(db(), owner, {
      kind: "post",
      limit: 1,
      cursor: first.nextCursor as string,
    });
    expect(second.items).toHaveLength(1);
    expect(second.nextCursor).toBeNull();
    expect(second.items[0]?.id).not.toBe(first.items[0]?.id);
  });

  it("refuses a filter it does not know, with the field named", async () => {
    for (const [options, field] of [
      [{ who: "robot" }, "who"],
      [{ kind: "post.draft" }, "kind"],
      [{ kind: "a%" }, "kind"],
      [{ kind: "Post" }, "kind"],
      [{ days: 3 }, "days"],
    ] as const) {
      const error = await refusal(listActivity(db(), owner, options));
      expect(error).toMatchObject({ code: "invalid_input", field });
    }
  });

  it("gives the name of a person or a key, and null when we no longer have it", async () => {
    await seed();
    const { id } = (
      await createAgentKey(db(), owner, { name: "Claude desktop", scopes: ["posts:read"] })
    ).key;
    await db()
      .insert(activityEntries)
      .values({ actorType: "agent_key", actorId: id, action: "post.draft_created" });
    const items = (await listActivity(db(), owner, { limit: 100 })).items;
    const name = (actorType: string, actorId: string | null) =>
      items.find((item) => item.actorType === actorType && item.actorId === actorId)?.actorName;
    expect(name("user", owner.type === "user" ? owner.id : "")).toBe("Kavya Menon");
    expect(name("agent_key", id)).toBe("Claude desktop");
    expect(name("agent_key", "key_gone")).toBeNull();
    expect(name("user", "usr_nobodyKnowsMe")).toBeNull();
    expect(name("system", null)).toBeNull();
  });

  it("is still owner only", async () => {
    expect((await refusal(listActivity(db(), editor, { who: "user" }))).code).toBe("not_allowed");
  });
});

describe("GET /api/v1/activity", () => {
  it("needs a signed-in owner, and never takes a key", async () => {
    expect((await request("/activity")).status).toBe(401);
    expect((await request("/activity", { bearer: "ap_madeUpKeyThatIsNotReal" })).status).toBe(401);
    const editorCookie = await signIn("editor@example.com", "editor");
    expect((await request("/activity", { cookie: editorCookie })).status).toBe(403);
  });

  it("lists entries newest first with names and details", async () => {
    const cookie = await signIn("owner@example.com", "owner");
    await seed();
    const response = await request("/activity?limit=2", { cookie });
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      data: { action: string; actorName: string | null; at: string; details: unknown }[];
      nextCursor: string | null;
    };
    expect(body.data.map((entry) => entry.action)).toEqual(["settings.updated", "keyboard.used"]);
    expect(body.data[0]?.actorName).toBe("Kavya Menon");
    expect(Number.isNaN(Date.parse(body.data[0]?.at ?? ""))).toBe(false);
    expect(body.data[0]?.details).toEqual({});
    expect(body.nextCursor).not.toBeNull();
  });

  it("never shows a key secret", async () => {
    const cookie = await signIn("owner@example.com", "owner");
    const ownerRow = await db().select().from(user);
    const actor: Actor = { type: "user", id: ownerRow[0]?.id ?? "", role: "owner" };
    const { secret } = await createAgentKey(db(), actor, {
      name: "Zapier",
      scopes: ["posts:read"],
    });
    const text = await (await request("/activity", { cookie })).text();
    expect(text).toContain("key.created");
    expect(text).toContain("Zapier");
    expect(text).not.toContain(secret);
  });

  it("answers bad filters with the one error shape", async () => {
    const cookie = await signIn("owner@example.com", "owner");
    for (const [query, field] of [
      ["?who=robot", "who"],
      ["?days=3", "days"],
      ["?kind=a.b", "kind"],
      ["?cursor=nonsense", "cursor"],
      ["?limit=0", "limit"],
    ]) {
      const response = await request(`/activity${query}`, { cookie });
      expect(response.status).toBe(400);
      const { error } = (await response.json()) as {
        error: { code: string; field: string | null };
      };
      expect(error.code).toBe("invalid_input");
      expect(error.field).toBe(field);
    }
  });
});
