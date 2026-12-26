import { env } from "cloudflare:test";
import { createAuth } from "@altpress/auth";
import {
  claimInvites,
  confirmSubscription,
  importSubscribers,
  saveEmailSettings,
  stopWaiting,
} from "@altpress/core";
import { createKeyRing } from "@altpress/crypto";
import { activityEntries, createDb, eq, subscribers, user } from "@altpress/db";
import { createTestOutbox } from "@altpress/email";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { outboxFor } from "../src/email";
import { signUnsubscribeToken } from "../src/unsubscribe-token";
import { resetDatabase } from "./migrate";

const BASE_URL = "http://localhost:8787";
const AUTH_SECRET = "made-up-test-secret-that-is-long-enough-123456";
const key32 = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
const MASTER_KEY = key32();
const FINGERPRINT = key32();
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
const POSTAL = "1 Example Road\nTown, 12345";
const byEmail = async (email: string) =>
  (await db().select().from(subscribers).where(eq(subscribers.email, email)))[0];
const add = (emails: string[]) =>
  importSubscribers(db(), owner, { source: "csv", people: emails.map((email) => ({ email })) });
const saveAddress = () =>
  saveEmailSettings(db(), createKeyRing([{ version: 1, key: MASTER_KEY }]), owner, {
    postalAddress: POSTAL,
  });

beforeEach(async () => {
  await resetDatabase();
  outboxFor({ ENV: "test" }).clear();
});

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
  const response = await auth.api.magicLinkVerify({ query: { token }, headers, asResponse: true });
  return response.headers
    .getSetCookie()
    .map((line) => line.split(";")[0])
    .filter((pair) => pair?.includes("session_token"))
    .join("; ");
}
const send = (cookie: string) =>
  createApp().request(
    `${BASE_URL}/api/v1/invites`,
    {
      method: "POST",
      headers: { cookie, origin: BASE_URL, "content-type": "application/json" },
      body: "{}",
    },
    testEnv,
  );
const page = (method: "GET" | "POST", token: string, extra: RequestInit = {}) =>
  createApp().request(`${BASE_URL}/unsubscribe/${token}`, { method, ...extra }, testEnv);

describe("the confirmation email footer", () => {
  it("has the postal address, a stop link and the one-click headers", async () => {
    await saveAddress();
    await add(["a@example.com"]);
    expect((await send(await ownerCookie())).status).toBe(200);
    const [mail] = outboxFor({ ENV: "test" }).messages;
    const stop = mail?.text.match(/http:\/\/localhost:8787\/unsubscribe\/(\S+)/);
    const id = (await byEmail("a@example.com"))?.id ?? "";
    expect(stop?.[1]).toBe(await signUnsubscribeToken(FINGERPRINT, id));
    expect(mail?.text).toContain(POSTAL);
    expect(mail?.text.indexOf(POSTAL)).toBeGreaterThan(mail?.text.indexOf("/unsubscribe/") ?? 0);
    expect(mail?.headers).toEqual({
      "List-Unsubscribe": `<http://localhost:8787/unsubscribe/${stop?.[1]}>`,
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    });
    expect(mail?.text).toContain("/confirm/");
  });

  it("is refused, with nothing sent, until a postal address is saved", async () => {
    await add(["a@example.com"]);
    const res = await send(await ownerCookie());
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({
      error: {
        code: "conflict",
        message: "Add your postal address in Settings, Email sending, first.",
        field: null,
      },
    });
    expect(outboxFor({ ENV: "test" }).messages).toHaveLength(0);
    expect((await byEmail("a@example.com"))?.tokenHash).toBeNull();
  });

  it("is refused when the site has no fingerprint key", async () => {
    await saveAddress();
    await add(["a@example.com"]);
    const cookie = await ownerCookie();
    const res = await createApp().request(
      `${BASE_URL}/api/v1/invites`,
      {
        method: "POST",
        headers: { cookie, origin: BASE_URL, "content-type": "application/json" },
        body: "{}",
      },
      { ...testEnv, FINGERPRINT_KEY: "" } as unknown as Env,
    );
    expect(res.status).toBe(409);
    expect(outboxFor({ ENV: "test" }).messages).toHaveLength(0);
  });
});

describe("/unsubscribe/:token", () => {
  async function waiting() {
    await add(["a@example.com"]);
    const id = (await byEmail("a@example.com"))?.id ?? "";
    return { id, token: await signUnsubscribeToken(FINGERPRINT, id) };
  }

  it("shows a button on GET and changes nothing", async () => {
    const { token } = await waiting();
    const res = await page("GET", token);
    expect(res.status).toBe(200);
    expect(await res.text()).toContain("Stop these emails");
    expect((await byEmail("a@example.com"))?.status).toBe("pending");
  });

  it("stops a waiting person on POST, for good, and an old link then still works", async () => {
    const { token } = await waiting();
    await claimInvites(db(), owner);
    const res = await page("POST", token);
    expect(res.status).toBe(200);
    expect(await res.text()).toContain("We will not email you again");
    const row = await byEmail("a@example.com");
    expect(row).toMatchObject({ status: "unsubscribed", tokenHash: null, tokenExpiresAt: null });
    const again = await page("POST", token);
    expect(again.status).toBe(200);
    expect(await again.text()).toContain("We will not email you again");
    // They are never asked again, and never put back.
    expect(await claimInvites(db(), owner)).toEqual([]);
    const log = await db()
      .select()
      .from(activityEntries)
      .where(eq(activityEntries.action, "subscriber.unsubscribed"));
    expect(log).toHaveLength(1);
    expect(JSON.stringify(log)).not.toContain("@");
  });

  it("accepts the one-click POST a mail app sends", async () => {
    const { token } = await waiting();
    const res = await page("POST", token, {
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: "List-Unsubscribe=One-Click",
    });
    expect(res.status).toBe(200);
    expect((await byEmail("a@example.com"))?.status).toBe("unsubscribed");
  });

  it("does not touch a person who already confirmed", async () => {
    const { token } = await waiting();
    const [invite] = await claimInvites(db(), owner);
    await confirmSubscription(db(), invite?.token ?? "");
    const res = await page("POST", token);
    expect(await res.text()).toContain("You already confirmed");
    expect((await byEmail("a@example.com"))?.status).toBe("confirmed");
  });

  it("refuses a link that is not ours, or is for someone else", async () => {
    const { id, token } = await waiting();
    const other = await signUnsubscribeToken(key32(), id);
    for (const bad of [
      "x",
      `${id}.abc`,
      other,
      `${token.slice(0, -1)}${token.endsWith("A") ? "B" : "A"}`,
      `sub_${"a".repeat(24)}.${token.split(".")[1]}`,
      `${token}.extra`,
    ]) {
      expect((await page("POST", bad)).status, bad).toBe(404);
      expect((await page("GET", bad)).status, bad).toBe(404);
    }
    expect((await byEmail("a@example.com"))?.status).toBe("pending");
    const noKey = await createApp().request(
      `${BASE_URL}/unsubscribe/${token}`,
      { method: "POST" },
      { ...testEnv, FINGERPRINT_KEY: "" } as unknown as Env,
    );
    expect(noKey.status).toBe(404);
  });

  it("refuses a signature with extra characters after the right ones", async () => {
    const { token } = await waiting();
    expect((await page("POST", `${token}0`)).status).toBe(404);
    expect((await page("POST", token.slice(0, -1))).status).toBe(404);
    expect((await byEmail("a@example.com"))?.status).toBe("pending");
  });

  it("is not the same proof as a preferences link", async () => {
    const { id } = await waiting();
    const { signPreferencesToken } = await import("../src/preferences-token");
    const preferences = await signPreferencesToken(FINGERPRINT, id);
    expect((await page("POST", preferences)).status).toBe(404);
  });
});

describe("stopWaiting", () => {
  it("says not_waiting for an unknown person", async () => {
    expect(await stopWaiting(db(), `sub_${"a".repeat(24)}`)).toBe("not_waiting");
  });
});
