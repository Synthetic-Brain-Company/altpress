import { env } from "cloudflare:test";
import { saveSecret } from "@altpress/core";
import { createKeyRing } from "@altpress/crypto";
import { activityEntries, createDb, eq, subscribers } from "@altpress/db";
import { EmailError, type ResendAdmin } from "@altpress/email";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { outboxFor } from "../src/email";
import { syncSubscribers } from "../src/subscriber-sync";
import { resetDatabase } from "./migrate";

const MASTER_KEY = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
const RING = createKeyRing([{ version: 1, key: MASTER_KEY }]);
const API_KEY = "re_madeUpKeyForTests123";
const SEGMENT = "seg_made_up_1";
const owner = { type: "user", id: "usr_00000000000000000000000a", role: "owner" } as const;

const testEnv = {
  ...env,
  ENV: "test",
  SITE_URL: "https://news.example.test",
  MASTER_KEY,
} as unknown as Env;
const db = () => createDb(env.DB);

let added: { apiKey: string; email: string; segmentId: string }[];
let failWith: EmailError | null;
let attempts: string[];
const fakeAdmin = (apiKey: string): ResendAdmin => ({
  async checkKey() {},
  async listDomains() {
    return [];
  },
  async getDomainRecords() {
    return [];
  },
  async listSegments() {
    return [];
  },
  async addContact(email, segmentId) {
    attempts.push(email);
    if (failWith) throw failWith;
    added.push({ apiKey, email, segmentId });
  },
  async createTopic() {
    throw new Error("Topics are not used in this test.");
  },
  async deleteContact() {
    throw new Error("Erasing is not used in this test.");
  },
});
const app = createApp({ resendAdmin: fakeAdmin });

async function connectResend() {
  await saveSecret(db(), RING, owner, "resend.apiKey", API_KEY);
  await saveSecret(db(), RING, owner, "resend.segmentId", SEGMENT, { showLastFour: false });
}

/** A reader signs up and clicks confirm. Returns the page of the confirm click. */
async function signUpAndConfirm(email: string) {
  await app.request(
    "/subscribe",
    {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ email }),
    },
    testEnv,
  );
  const token = outboxFor(testEnv)
    .messages.at(-1)
    ?.text.match(/\/confirm\/([A-Za-z0-9_-]{32})/)?.[1];
  return app.request(`/confirm/${token}`, { method: "POST" }, testEnv);
}

async function addRow(email: string, status: string, resendSyncedAt: Date | null = null) {
  await db()
    .insert(subscribers)
    .values({
      email,
      status: status as "confirmed",
      requestedAt: new Date(),
      confirmedAt: new Date(),
      resendSyncedAt,
    });
}

const row = async (email: string) =>
  (await db().select().from(subscribers).where(eq(subscribers.email, email)))[0];

beforeEach(async () => {
  await resetDatabase();
  outboxFor(testEnv).clear();
  added = [];
  attempts = [];
  failWith = null;
});

describe("a confirmed reader becomes a Resend contact", () => {
  it("makes the contact with the saved key and segment, and records it without the address", async () => {
    await connectResend();
    const res = await signUpAndConfirm("reader@example.test");
    expect(res.status).toBe(200);
    expect(added).toEqual([{ apiKey: API_KEY, email: "reader@example.test", segmentId: SEGMENT }]);
    const saved = await row("reader@example.test");
    expect(saved?.resendSyncedAt).toBeInstanceOf(Date);
    const entries = await db().select().from(activityEntries);
    const synced = entries.find((entry) => entry.action === "subscriber.synced");
    expect(synced?.targetId).toBe(saved?.id);
    expect(JSON.stringify(entries)).not.toContain("reader@example.test");
  });

  it("does nothing, and still welcomes the reader, when Resend is not connected yet", async () => {
    const res = await signUpAndConfirm("reader@example.test");
    expect(await res.text()).toContain("You are subscribed");
    expect(added).toEqual([]);
    expect((await row("reader@example.test"))?.resendSyncedAt).toBeNull();
  });

  it("does nothing when the key is saved but no segment is chosen", async () => {
    await saveSecret(db(), RING, owner, "resend.apiKey", API_KEY);
    await signUpAndConfirm("reader@example.test");
    expect(added).toEqual([]);
  });

  it("keeps the reader for the next run when Resend fails, then makes the contact", async () => {
    await connectResend();
    failWith = new EmailError("provider_error", "Resend is down.", true, 503);
    const res = await signUpAndConfirm("reader@example.test");
    expect(await res.text()).toContain("You are subscribed");
    expect((await row("reader@example.test"))?.status).toBe("confirmed");
    expect((await row("reader@example.test"))?.resendSyncedAt).toBeNull();

    failWith = null;
    expect(await syncSubscribers(testEnv, { admin: fakeAdmin })).toBe(1);
    expect(added.map((item) => item.email)).toEqual(["reader@example.test"]);
    expect((await row("reader@example.test"))?.resendSyncedAt).toBeInstanceOf(Date);
  });
});

describe("syncSubscribers", () => {
  it("never sends a reader who is pending or has left", async () => {
    await connectResend();
    for (const status of ["pending", "unsubscribed", "bounced", "complained"]) {
      await addRow(`${status}@example.test`, status);
    }
    expect(await syncSubscribers(testEnv, { admin: fakeAdmin })).toBe(0);
    expect(added).toEqual([]);
  });

  it("does not make a contact twice", async () => {
    await connectResend();
    await addRow("done@example.test", "confirmed", new Date());
    await addRow("new@example.test", "confirmed");
    expect(await syncSubscribers(testEnv, { admin: fakeAdmin })).toBe(1);
    expect(await syncSubscribers(testEnv, { admin: fakeAdmin })).toBe(0);
    expect(added.map((item) => item.email)).toEqual(["new@example.test"]);
  });

  it("stops at the first failure and leaves everyone unmarked for the next run", async () => {
    await connectResend();
    await addRow("one@example.test", "confirmed");
    await addRow("two@example.test", "confirmed");
    failWith = new EmailError("invalid_key", "Resend does not accept this key.");
    expect(await syncSubscribers(testEnv, { admin: fakeAdmin })).toBe(0);
    expect(attempts).toEqual(["one@example.test"]);
    expect((await row("one@example.test"))?.resendSyncedAt).toBeNull();
    expect((await row("two@example.test"))?.resendSyncedAt).toBeNull();
  });

  it("makes at most 20 contacts in one run", async () => {
    await connectResend();
    for (let i = 0; i < 25; i += 1) await addRow(`r${i}@example.test`, "confirmed");
    expect(await syncSubscribers(testEnv, { admin: fakeAdmin })).toBe(20);
    expect(await syncSubscribers(testEnv, { admin: fakeAdmin })).toBe(5);
  });

  it("does nothing without the master key", async () => {
    await connectResend();
    await addRow("one@example.test", "confirmed");
    const noKey = { ...testEnv, MASTER_KEY: undefined } as unknown as Env;
    expect(await syncSubscribers(noKey, { admin: fakeAdmin })).toBe(0);
    expect(added).toEqual([]);
  });
});
