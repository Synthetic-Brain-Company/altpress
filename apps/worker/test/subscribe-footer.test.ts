import { env } from "cloudflare:test";
import { requestSubscription, saveEmailSettings } from "@altpress/core";
import { createKeyRing } from "@altpress/crypto";
import { createDb, eq, subscribers } from "@altpress/db";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { outboxFor } from "../src/email";
import { signUnsubscribeToken } from "../src/unsubscribe-token";
import { resetDatabase } from "./migrate";

const key32 = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
const MASTER_KEY = key32();
const FINGERPRINT = key32();
const SITE = "https://news.example.test";
const baseEnv = { ...env, ENV: "test", SITE_URL: SITE, MASTER_KEY } as unknown as Env;
const withKey = { ...baseEnv, FINGERPRINT_KEY: FINGERPRINT } as unknown as Env;
const owner = { type: "user", id: "usr_00000000000000000000000a", role: "owner" } as const;
const POSTAL = "1 Example Road\nTown, 12345";
const db = () => createDb(env.DB);
const saveAddress = () =>
  saveEmailSettings(db(), createKeyRing([{ version: 1, key: MASTER_KEY }]), owner, {
    postalAddress: POSTAL,
  });
const signUp = (email: string, testEnv: Env) =>
  createApp().request(
    "/subscribe",
    {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ email }),
    },
    testEnv,
  );
const mails = () => outboxFor({ ENV: "test" }).messages;
const byEmail = async (email: string) =>
  (await db().select().from(subscribers).where(eq(subscribers.email, email)))[0];

beforeEach(async () => {
  await resetDatabase();
  outboxFor({ ENV: "test" }).clear();
});

describe("the sign-up confirmation email footer", () => {
  it("has a stop link for this person, the postal address and the one-click headers", async () => {
    await saveAddress();
    expect((await signUp("reader@example.test", withKey)).status).toBe(200);
    const [mail] = mails();
    const id = (await byEmail("reader@example.test"))?.id ?? "";
    const stop = `${SITE}/unsubscribe/${await signUnsubscribeToken(FINGERPRINT, id)}`;
    expect(mail?.text).toContain(`Stop here and we will not email you again:\n${stop}`);
    expect(mail?.text).toContain(POSTAL);
    expect(mail?.text).toMatch(/ignore this email and nothing will happen\.\n\nDo not want it\?/);
    expect(mail?.headers?.["List-Unsubscribe"]).toBe(`<${stop}>`);
    expect(mail?.headers?.["List-Unsubscribe-Post"]).toBe("List-Unsubscribe=One-Click");
    // The first lines are as before.
    expect(mail?.text.startsWith("Open this link to confirm your subscription to ")).toBe(true);
    expect(mail?.text).toContain(`${SITE}/confirm/`);
  });

  it("the stop link works for a person who has not confirmed yet", async () => {
    await saveAddress();
    await signUp("reader@example.test", withKey);
    const token = mails()[0]?.text.match(/\/unsubscribe\/(\S+)/)?.[1] ?? "";
    const res = await createApp().request(`/unsubscribe/${token}`, { method: "POST" }, withKey);
    expect(res.status).toBe(200);
    expect((await byEmail("reader@example.test"))?.status).toBe("unsubscribed");
  });

  it("still sends, with no address line, when no postal address is saved", async () => {
    expect((await signUp("reader@example.test", withKey)).status).toBe(200);
    const [mail] = mails();
    expect(mail?.text).toContain("/unsubscribe/");
    expect(mail?.text).not.toContain("Example Road");
    expect(mail?.text.endsWith("\n")).toBe(false);
  });

  it("still sends, with no stop link and no headers, when there is no fingerprint key", async () => {
    await saveAddress();
    expect((await signUp("reader@example.test", baseEnv)).status).toBe(200);
    const [mail] = mails();
    expect(mail?.text).toContain(POSTAL);
    expect(mail?.text).not.toContain("/unsubscribe/");
    expect(mail?.text).not.toContain("Do not want it?");
    expect(mail?.headers).toBeUndefined();
  });

  it("is the old text when nothing is set up", async () => {
    await signUp("reader@example.test", baseEnv);
    const [mail] = mails();
    expect(mail?.text).toMatch(/ignore this email and nothing will happen\.$/);
  });
});

describe("requestSubscription", () => {
  it("says who the link is for, for a new person and for one who asks again later", async () => {
    const first = await requestSubscription(db(), { email: "a@example.com" });
    const row = await byEmail("a@example.com");
    expect(first.send?.id).toBe(row?.id);
    const later = new Date(Date.now() + 24 * 60 * 60 * 1000);
    const again = await requestSubscription(db(), { email: "a@example.com" }, later);
    expect(again.send?.id).toBe(row?.id);
    expect(again.send?.token).not.toBe(first.send?.token);
  });
});
