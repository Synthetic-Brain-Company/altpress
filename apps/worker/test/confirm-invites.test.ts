import { env } from "cloudflare:test";
import { createAuth } from "@altpress/auth";
import {
  claimInvites,
  confirmSubscription,
  countWaitingInvites,
  createAgentKey,
  INVITES_PER_CALL,
  importSubscribers,
  releaseInvite,
  requestSubscription,
  saveEmailSettings,
} from "@altpress/core";
import { createKeyRing } from "@altpress/crypto";
import { activityEntries, createDb, eq, subscribers, user } from "@altpress/db";
import { createTestOutbox } from "@altpress/email";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app";
import { outboxFor } from "../src/email";
import { resetDatabase } from "./migrate";

const BASE_URL = "http://localhost:8787";
const AUTH_SECRET = "made-up-test-secret-that-is-long-enough-123456";
const MASTER_KEY = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
const FINGERPRINT = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
const testEnv = {
  ...env,
  ENV: "test",
  SITE_URL: BASE_URL,
  BETTER_AUTH_SECRET: AUTH_SECRET,
  MASTER_KEY,
  FINGERPRINT_KEY: FINGERPRINT,
} as unknown as Env;
const db = () => createDb(env.DB);
const owner = { type: "user", id: "usr_00000000000000000000000a", role: "owner" } as const;
const editor = { type: "user", id: "usr_00000000000000000000000b", role: "editor" } as const;
const NOW = new Date("2026-12-23T12:00:00Z");
const LATER = new Date("2026-12-26T12:00:00Z");
const byEmail = async (email: string) =>
  (await db().select().from(subscribers).where(eq(subscribers.email, email)))[0];
const add = (emails: string[], source: "substack" | "csv" = "substack") =>
  importSubscribers(db(), owner, { source, people: emails.map((email) => ({ email })) }, NOW);
const people = (n: number) =>
  Array.from({ length: n }, (_, i) => `p${String(i).padStart(3, "0")}@example.com`);

const POSTAL = "1 Example Road\nTown, 12345";
const saveAddress = () =>
  saveEmailSettings(db(), createKeyRing([{ version: 1, key: MASTER_KEY }]), owner, {
    postalAddress: POSTAL,
  });

beforeEach(async () => {
  await resetDatabase();
  outboxFor({ ENV: "test" }).clear();
});

describe("claimInvites", () => {
  it("counts and takes only imported people who are waiting, ten at a time", async () => {
    await add(people(25));
    await add(["csv@example.com"], "csv");
    await db()
      .insert(subscribers)
      .values({ email: "form@example.com", status: "pending", source: "site", requestedAt: NOW });
    expect(await countWaitingInvites(db(), owner, NOW)).toBe(26);
    const first = await claimInvites(db(), owner, NOW);
    expect(first).toHaveLength(INVITES_PER_CALL);
    expect(first.every((invite) => invite.token.length === 32)).toBe(true);
    expect(await countWaitingInvites(db(), owner, NOW)).toBe(16);
    const second = await claimInvites(db(), owner, NOW);
    expect(second.map((i) => i.email)).not.toEqual(expect.arrayContaining([first[0]?.email]));
    expect((await byEmail("form@example.com"))?.tokenHash).toBeNull();
  });

  it("stores only a hash, and the link then confirms the person", async () => {
    await add(["a@example.com"]);
    const [invite] = await claimInvites(db(), owner, NOW);
    const row = await byEmail("a@example.com");
    expect(row?.tokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(row)).not.toContain(invite?.token ?? "x");
    expect(row?.tokenExpiresAt?.toISOString()).toBe("2026-12-25T12:00:00.000Z");
    expect(row?.requestedAt.toISOString()).toBe(NOW.toISOString());
    expect(await confirmSubscription(db(), invite?.token ?? "", NOW)).toBe("confirmed");
    expect((await byEmail("a@example.com"))?.status).toBe("confirmed");
  });

  it("never takes someone who left, confirmed, or already has a link that works", async () => {
    await add(["pending@example.com", "live@example.com"]);
    await db()
      .insert(subscribers)
      .values(
        (["confirmed", "unsubscribed", "bounced", "complained"] as const).map((status) => ({
          email: `${status}@example.com`,
          status,
          source: "substack",
          requestedAt: NOW,
        })),
      );
    await claimInvites(db(), owner, NOW, 1);
    expect((await claimInvites(db(), owner, NOW)).map((i) => i.email)).toEqual([
      "pending@example.com",
    ]);
    expect(await countWaitingInvites(db(), owner, NOW)).toBe(0);
    expect(await claimInvites(db(), owner, NOW)).toEqual([]);
  });

  it("asks again after a failed send, but not after the link has ended (that is a reminder)", async () => {
    await add(["a@example.com", "b@example.com"]);
    const [a] = await claimInvites(db(), owner, NOW, 1);
    expect(await countWaitingInvites(db(), owner, NOW)).toBe(1);
    expect(await countWaitingInvites(db(), owner, LATER)).toBe(1);
    await releaseInvite(db(), (await byEmail(a?.email ?? ""))?.id ?? "");
    expect(await countWaitingInvites(db(), owner, NOW)).toBe(2);
    expect((await claimInvites(db(), owner, LATER)).map((i) => i.email)).toEqual([
      "a@example.com",
      "b@example.com",
    ]);
  });

  it("never gives one person two links when two calls run at once", async () => {
    await add(people(8));
    const [one, two] = await Promise.all([
      claimInvites(db(), owner, NOW),
      claimInvites(db(), owner, NOW),
    ]);
    const all = [...one, ...two].map((i) => i.email);
    expect(new Set(all).size).toBe(all.length);
    expect(all).toHaveLength(8);
  });

  it("is for the owner only", async () => {
    await add(["a@example.com"]);
    const key = {
      type: "agent_key",
      id: "key_000000000000000000000001",
      scopes: ["subscribers:read"],
    } as const;
    for (const actor of [editor, key, { type: "system" } as const]) {
      await expect(claimInvites(db(), actor, NOW)).rejects.toMatchObject({ code: "not_allowed" });
      await expect(countWaitingInvites(db(), actor, NOW)).rejects.toMatchObject({
        code: "not_allowed",
      });
    }
    expect((await byEmail("a@example.com"))?.tokenHash).toBeNull();
  });

  it("lets a person who got the email still sign up again later", async () => {
    await add(["a@example.com"]);
    await claimInvites(db(), owner, NOW);
    expect((await requestSubscription(db(), { email: "a@example.com" }, NOW)).send).toBeNull();
    expect(
      (await requestSubscription(db(), { email: "a@example.com" }, LATER)).send,
    ).not.toBeNull();
  });
});

describe("/api/v1/invites", () => {
  beforeEach(saveAddress);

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
  const call = (method: "GET" | "POST", headers: Record<string, string>) =>
    createApp().request(
      `${BASE_URL}/api/v1/invites`,
      {
        method,
        headers: {
          ...headers,
          origin: BASE_URL,
          ...(method === "POST" ? { "content-type": "application/json" } : {}),
        },
        body: method === "POST" ? "{}" : undefined,
      },
      testEnv,
    );
  const sentMail = () =>
    outboxFor({ ENV: "test" }).messages.filter((m) => m.subject.startsWith("Please confirm"));

  it("says how many are waiting, then sends ten at a time with a working link", async () => {
    const cookie = await signIn("owner@example.test", "owner");
    await add(people(12));
    const count = await call("GET", { cookie });
    expect(count.headers.get("cache-control")).toBe("no-store");
    expect(await count.json()).toEqual({
      data: {
        waiting: 12,
        live: 0,
        reminders: 0,
        run: { state: "idle", kind: null, startedAt: null, last: null },
      },
    });

    const first = await call("POST", { cookie });
    expect(first.status).toBe(200);
    expect(await first.json()).toEqual({
      data: { sent: 10, failed: 0, waiting: 2, problem: null },
    });
    expect(sentMail()).toHaveLength(10);
    const message = sentMail()[0];
    const link = message?.text.match(/http:\/\/localhost:8787\/confirm\/(\S+)/);
    expect(link?.[1]).toHaveLength(32);
    expect(message?.to).toBe("p000@example.com");
    expect(message?.idempotencyKey).toBe(`confirm-${link?.[1]?.slice(0, 16)}`);
    expect(await confirmSubscription(db(), link?.[1] ?? "")).toBe("confirmed");

    expect(await (await call("POST", { cookie })).json()).toEqual({
      data: { sent: 2, failed: 0, waiting: 0, problem: null },
    });
    expect(sentMail()).toHaveLength(12);
    expect(await (await call("POST", { cookie })).json()).toEqual({
      data: { sent: 0, failed: 0, waiting: 0, problem: null },
    });
    expect(sentMail()).toHaveLength(12);
  });

  it("writes one entry for each call with counts only, never an address", async () => {
    const cookie = await signIn("owner@example.test", "owner");
    await add(["a@example.com", "b@example.com"]);
    await call("POST", { cookie });
    await call("POST", { cookie });
    const log = await db()
      .select()
      .from(activityEntries)
      .where(eq(activityEntries.action, "subscribers.invited"));
    expect(log).toHaveLength(1);
    expect(JSON.parse(log[0]?.details ?? "{}")).toEqual({ sent: 2, failed: 0 });
    expect(JSON.stringify(await db().select().from(activityEntries))).not.toContain(
      "a@example.com",
    );
  });

  it("stops at the first failed send, says so, and asks the rest again next time", async () => {
    const cookie = await signIn("owner@example.test", "owner");
    await add(people(5));
    const outbox = outboxFor({ ENV: "test" });
    const original = outbox.send.bind(outbox);
    let calls = 0;
    const spy = vi.spyOn(outbox, "send").mockImplementation(async (message) => {
      calls += 1;
      if (calls === 3) throw new Error("Resend is down");
      return original(message);
    });
    const res = await call("POST", { cookie });
    spy.mockRestore();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      data: {
        sent: 2,
        failed: 3,
        waiting: 3,
        problem: "We could not send the emails. Check Email sending in settings, then try again.",
      },
    });
    expect(calls).toBe(3);
    expect(sentMail()).toHaveLength(2);
    for (const email of ["p002@example.com", "p003@example.com", "p004@example.com"]) {
      expect((await byEmail(email))?.tokenHash, email).toBeNull();
    }
    const log = await db()
      .select()
      .from(activityEntries)
      .where(eq(activityEntries.action, "subscribers.invited"));
    expect(JSON.parse(log[0]?.details ?? "{}")).toEqual({ sent: 2, failed: 3 });
    expect(await (await call("POST", { cookie })).json()).toEqual({
      data: { sent: 3, failed: 0, waiting: 0, problem: null },
    });
  });

  it("is for the owner only", async () => {
    await add(["a@example.com"]);
    expect((await call("GET", {})).status).toBe(401);
    expect((await call("POST", {})).status).toBe(401);
    const editorCookie = await signIn("editor@example.test", "editor");
    expect((await call("GET", { cookie: editorCookie })).status).toBe(403);
    expect(
      (
        (await (await call("POST", { cookie: editorCookie })).json()) as {
          error: { code: string; message: string };
        }
      ).error,
    ).toMatchObject({
      code: "not_allowed",
      message: "Only the owner can send confirmation emails.",
    });
    expect((await call("POST", { cookie: editorCookie })).status).toBe(403);
    const made = await createAgentKey(db(), owner, {
      name: "Key",
      scopes: ["subscribers:read", "send:request"],
    });
    expect((await call("POST", { authorization: `Bearer ${made.secret}` })).status).toBe(401);
    expect(sentMail()).toHaveLength(0);
    expect((await byEmail("a@example.com"))?.tokenHash).toBeNull();
  });
});
