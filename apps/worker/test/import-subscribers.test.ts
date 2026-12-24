import { env } from "cloudflare:test";
import { createAuth } from "@altpress/auth";
import {
  confirmSubscription,
  createAgentKey,
  importSubscribers,
  listUnsyncedSubscribers,
  MAX_IMPORT_PEOPLE,
  markSubscriberLeft,
  requestSubscription,
} from "@altpress/core";
import { activityEntries, createDb, eq, subscribers, user } from "@altpress/db";
import { createTestOutbox } from "@altpress/email";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { resetDatabase } from "./migrate";

const BASE_URL = "http://localhost:8787";
const AUTH_SECRET = "made-up-test-secret-that-is-long-enough-123456";
const MASTER_KEY = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
const testEnv = {
  ...env,
  ENV: "test",
  SITE_URL: BASE_URL,
  BETTER_AUTH_SECRET: AUTH_SECRET,
  MASTER_KEY,
} as unknown as Env;
const db = () => createDb(env.DB);
const owner = { type: "user", id: "usr_00000000000000000000000a", role: "owner" } as const;
const editor = { type: "user", id: "usr_00000000000000000000000b", role: "editor" } as const;
const key = {
  type: "agent_key",
  id: "key_000000000000000000000001",
  scopes: ["subscribers:read"],
} as const;
const NOW = new Date("2026-12-23T12:00:00Z");
const run = (people: { email: unknown; joinedAt?: unknown }[]) =>
  importSubscribers(db(), owner, { source: "substack", people }, NOW);
const rows = () => db().select().from(subscribers);
const byEmail = async (email: string) =>
  (await db().select().from(subscribers).where(eq(subscribers.email, email)))[0];

beforeEach(async () => {
  await resetDatabase();
});

describe("importSubscribers", () => {
  it("adds people as waiting to confirm: no token, no Resend contact, no confirm date", async () => {
    const result = await run([
      { email: " Reader.One@Example.com ", joinedAt: "2026-01-10T00:00:00.000Z" },
      { email: "reader.two@example.org" },
    ]);
    expect(result).toEqual({ added: 2, already: 0, invalid: 0 });
    const one = await byEmail("reader.one@example.com");
    expect(one).toMatchObject({
      status: "pending",
      source: "substack",
      tokenHash: null,
      tokenExpiresAt: null,
      confirmedAt: null,
      resendSyncedAt: null,
    });
    expect(one?.requestedAt.toISOString()).toBe("2026-01-10T00:00:00.000Z");
    expect(one?.id).toMatch(/^sub_[0-9A-Za-z]{24}$/);
    expect((await byEmail("reader.two@example.org"))?.requestedAt.toISOString()).toBe(
      NOW.toISOString(),
    );
    expect(await listUnsyncedSubscribers(db(), 100)).toEqual([]);
  });

  it("uses today for a join day that is not usable", async () => {
    await run([
      { email: "a@example.com", joinedAt: "nonsense" },
      { email: "b@example.com", joinedAt: "1970-01-01T00:00:00Z" },
      { email: "c@example.com", joinedAt: "2030-01-01T00:00:00Z" },
      { email: "d@example.com", joinedAt: 5 },
    ]);
    for (const email of ["a", "b", "c", "d"]) {
      expect((await byEmail(`${email}@example.com`))?.requestedAt.toISOString(), email).toBe(
        NOW.toISOString(),
      );
    }
  });

  it("counts what it skips: bad addresses and repeats in the same call", async () => {
    const result = await run([
      { email: "a@example.com" },
      { email: "A@example.com" },
      { email: "not an email" },
      { email: 42 },
      { email: null },
      { email: "" },
      { email: `${"a".repeat(250)}@example.com` },
      { email: "a\u0000b@example.com" },
      { email: "a\u007f@example.com" },
    ]);
    expect(result).toEqual({ added: 1, already: 0, invalid: 8 });
    expect(await rows()).toHaveLength(1);
  });

  it("leaves everyone who is on the list as they are, and never puts back a person who left", async () => {
    const now = new Date("2026-06-01T00:00:00Z");
    const make = (
      email: string,
      status: "pending" | "confirmed" | "unsubscribed" | "bounced" | "complained",
    ) =>
      db()
        .insert(subscribers)
        .values({
          email,
          status,
          source: "site",
          requestedAt: now,
          tokenHash: status === "pending" ? "hash" : null,
          confirmedAt: status === "confirmed" ? now : null,
          resendSyncedAt: status === "confirmed" ? now : null,
        });
    for (const status of [
      "pending",
      "confirmed",
      "unsubscribed",
      "bounced",
      "complained",
    ] as const) {
      await make(`${status}@example.com`, status);
    }
    const before = await rows();
    const result = await run([
      ...before.map((row) => ({
        email: row.email.toUpperCase(),
        joinedAt: "2026-02-01T00:00:00Z",
      })),
      { email: "new@example.com" },
    ]);
    expect(result).toEqual({ added: 1, already: 5, invalid: 0 });
    const [entry] = await db()
      .select()
      .from(activityEntries)
      .where(eq(activityEntries.action, "subscribers.imported"));
    expect(JSON.parse(entry?.details ?? "{}")).toEqual({
      source: "substack",
      added: 1,
      already: 5,
      invalid: 0,
    });
    for (const old of before) {
      expect(await byEmail(old.email), old.email).toEqual(old);
    }
  });

  it("is safe to run twice, and twice at once", async () => {
    const people = Array.from({ length: 30 }, (_, i) => ({ email: `p${i}@example.com` }));
    const [first, second] = await Promise.all([run(people), run(people)]);
    expect(first.added + second.added).toBe(30);
    expect(await rows()).toHaveLength(30);
    expect(await run(people)).toEqual({ added: 0, already: 30, invalid: 0 });
  });

  it("takes between 1 and 100 people at a time", async () => {
    expect(MAX_IMPORT_PEOPLE).toBe(100);
    await expect(run([])).rejects.toMatchObject({ code: "invalid_input", field: "people" });
    await expect(
      run(Array.from({ length: 101 }, (_, i) => ({ email: `p${i}@example.com` }))),
    ).rejects.toMatchObject({ code: "invalid_input" });
    expect(await rows()).toHaveLength(0);
    const full = await run(Array.from({ length: 100 }, (_, i) => ({ email: `p${i}@example.com` })));
    expect(full.added).toBe(100);
  });

  it("is for the owner only", async () => {
    for (const actor of [editor, key, { type: "system" } as const]) {
      await expect(
        importSubscribers(
          db(),
          actor,
          { source: "substack", people: [{ email: "a@example.com" }] },
          NOW,
        ),
      ).rejects.toMatchObject({ code: "not_allowed" });
    }
    expect(await rows()).toHaveLength(0);
  });

  it("writes one entry for the owner with counts, and never an address", async () => {
    await run([{ email: "a@example.com" }, { email: "b@example.com" }, { email: "bad" }]);
    await run([{ email: "a@example.com" }]);
    const log = await db()
      .select()
      .from(activityEntries)
      .where(eq(activityEntries.action, "subscribers.imported"));
    expect(log).toHaveLength(1);
    expect(log[0]).toMatchObject({ actorType: "user", actorId: owner.id, targetType: "import" });
    expect(JSON.parse(log[0]?.details ?? "{}")).toEqual({
      source: "substack",
      added: 2,
      already: 0,
      invalid: 1,
    });
    const all = JSON.stringify(await db().select().from(activityEntries));
    expect(all).not.toContain("@");
  });

  it("lets an imported person confirm through the normal sign-up, and only then become a contact", async () => {
    await run([{ email: "reader@example.com", joinedAt: "2026-01-10T00:00:00Z" }]);
    const asked = await requestSubscription(db(), { email: "reader@example.com" });
    expect(asked.send?.email).toBe("reader@example.com");
    expect(await listUnsyncedSubscribers(db(), 10)).toEqual([]);
    expect(await confirmSubscription(db(), asked.send?.token ?? "")).toBe("confirmed");
    expect((await byEmail("reader@example.com"))?.source).toBe("substack");
    expect((await listUnsyncedSubscribers(db(), 10)).map((row) => row.email)).toEqual([
      "reader@example.com",
    ]);
  });

  it("lets Resend's word win: a person who unsubscribes stays gone", async () => {
    await run([{ email: "reader@example.com" }]);
    expect(await markSubscriberLeft(db(), "reader@example.com", "unsubscribed")).toBe(true);
    expect(await run([{ email: "reader@example.com" }])).toEqual({
      added: 0,
      already: 1,
      invalid: 0,
    });
    expect((await byEmail("reader@example.com"))?.status).toBe("unsubscribed");
  });
});

describe("POST /api/v1/imports/substack/subscribers", () => {
  async function signIn(email: string, role: "owner" | "editor") {
    await db().insert(user).values({ name: "Example Person", email, emailVerified: true, role });
    const outbox = createTestOutbox({ ENV: "test" });
    const auth = createAuth({ db: db(), email: outbox, secret: AUTH_SECRET, baseURL: BASE_URL });
    const headers = new Headers({ origin: BASE_URL, host: "localhost:8787" });
    await auth.api.signInMagicLink({ body: { email }, headers });
    const url = outbox.messages.at(-1)?.text.match(/https?:\/\/\S+/)?.[0] ?? "";
    const token = new URL(url || BASE_URL).searchParams.get("token") ?? "";
    const response = await auth.api.magicLinkVerify({
      query: { token },
      headers,
      asResponse: true,
    });
    return response.headers
      .getSetCookie()
      .map((line) => line.split(";")[0])
      .filter((pair) => pair?.includes("session_token"))
      .join("; ");
  }
  const send = (headers: Record<string, string>, body: unknown) =>
    createApp().request(
      `${BASE_URL}/api/v1/imports/substack/subscribers`,
      {
        method: "POST",
        headers: { ...headers, "content-type": "application/json", origin: BASE_URL },
        body: typeof body === "string" ? body : JSON.stringify(body),
      },
      testEnv,
    );

  it("adds people and answers with the counts", async () => {
    const cookie = await signIn("owner@example.test", "owner");
    const res = await send(
      { cookie },
      {
        people: [
          { email: "a@example.com", joinedAt: "2026-01-10T00:00:00Z" },
          { email: "bad" },
          { email: "a@example.com" },
        ],
      },
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({ data: { added: 1, already: 0, invalid: 2 } });
    expect(await rows()).toHaveLength(1);
    const again = await send({ cookie }, { people: [{ email: "a@example.com" }] });
    expect(await again.json()).toEqual({ data: { added: 0, already: 1, invalid: 0 } });
  });

  it("is for the owner only", async () => {
    const body = { people: [{ email: "a@example.com" }] };
    expect((await send({}, body)).status).toBe(401);
    const editorCookie = await signIn("editor@example.test", "editor");
    expect((await send({ cookie: editorCookie }, body)).status).toBe(403);
    const made = await createAgentKey(db(), owner, { name: "Key", scopes: ["subscribers:read"] });
    expect((await send({ authorization: `Bearer ${made.secret}` }, body)).status).toBe(401);
    expect(await rows()).toHaveLength(0);
  });

  it("refuses a bad body", async () => {
    const cookie = await signIn("owner@example.test", "owner");
    for (const bad of [
      "{",
      {},
      { people: [] },
      { people: "a@example.com" },
      { people: [{ email: 5 }] },
      { people: [{ email: "a@example.com", extra: 1 }] },
      { people: [{ email: "a@example.com" }], extra: 1 },
      { people: [{ email: "a".repeat(401) }] },
      { people: Array.from({ length: 101 }, (_, i) => ({ email: `p${i}@example.com` })) },
    ]) {
      const res = await send({ cookie }, bad);
      expect(res.status, JSON.stringify(bad).slice(0, 60)).toBe(400);
      expect(((await res.json()) as { error: { code: string } }).error.code).toBe("invalid_input");
    }
    expect(await rows()).toHaveLength(0);
  });
});

describe("POST /api/v1/imports/subscribers (a CSV file)", () => {
  async function ownerCookie() {
    await db().insert(user).values({
      name: "Example Person",
      email: "owner@example.test",
      emailVerified: true,
      role: "owner",
    });
    const outbox = createTestOutbox({ ENV: "test" });
    const auth = createAuth({ db: db(), email: outbox, secret: AUTH_SECRET, baseURL: BASE_URL });
    const headers = new Headers({ origin: BASE_URL, host: "localhost:8787" });
    await auth.api.signInMagicLink({ body: { email: "owner@example.test" }, headers });
    const url = outbox.messages.at(-1)?.text.match(/https?:\/\/\S+/)?.[0] ?? "";
    const token = new URL(url || BASE_URL).searchParams.get("token") ?? "";
    const response = await auth.api.magicLinkVerify({
      query: { token },
      headers,
      asResponse: true,
    });
    return response.headers
      .getSetCookie()
      .map((line) => line.split(";")[0])
      .filter((pair) => pair?.includes("session_token"))
      .join("; ");
  }
  const post = (path: string, headers: Record<string, string>, body: unknown) =>
    createApp().request(
      `${BASE_URL}/api/v1/imports${path}`,
      {
        method: "POST",
        headers: { ...headers, "content-type": "application/json", origin: BASE_URL },
        body: JSON.stringify(body),
      },
      testEnv,
    );

  it("adds people with the source csv, and the Substack route keeps substack", async () => {
    const cookie = await ownerCookie();
    const people = (email: string) => ({ people: [{ email }] });
    const first = await post("/subscribers", { cookie }, people("a@example.com"));
    expect(first.status).toBe(200);
    expect(first.headers.get("cache-control")).toBe("no-store");
    expect(await first.json()).toEqual({ data: { added: 1, already: 0, invalid: 0 } });
    await post("/substack/subscribers", { cookie }, people("b@example.com"));
    expect((await byEmail("a@example.com"))?.source).toBe("csv");
    expect((await byEmail("b@example.com"))?.source).toBe("substack");
    expect((await byEmail("a@example.com"))?.status).toBe("pending");
    const log = await db()
      .select()
      .from(activityEntries)
      .where(eq(activityEntries.action, "subscribers.imported"));
    expect(log.map((row) => JSON.parse(row.details ?? "{}").source).sort()).toEqual([
      "csv",
      "substack",
    ]);
  });

  it("is for the owner only, and refuses a bad body", async () => {
    const body = { people: [{ email: "a@example.com" }] };
    expect((await post("/subscribers", {}, body)).status).toBe(401);
    const cookie = await ownerCookie();
    for (const bad of [{}, { people: [] }, { people: [{ email: "a@example.com", extra: 1 }] }]) {
      expect((await post("/subscribers", { cookie }, bad)).status).toBe(400);
    }
    expect(await rows()).toHaveLength(0);
  });
});
