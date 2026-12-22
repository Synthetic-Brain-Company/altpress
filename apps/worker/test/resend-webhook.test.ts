import { env } from "cloudflare:test";
import { createAuth } from "@altpress/auth";
import { saveResendWebhookSecret } from "@altpress/core";
import { createKeyRing } from "@altpress/crypto";
import { activityEntries, createDb, eq, secrets, subscribers, user } from "@altpress/db";
import { createTestOutbox } from "@altpress/email";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { verifyWebhook } from "../src/resend-webhook";
import { resetDatabase } from "./migrate";

const BASE_URL = "http://localhost:8787";
const AUTH_SECRET = "made-up-test-secret-that-is-long-enough-123456";
const MASTER_KEY = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
const RING = createKeyRing([{ version: 1, key: MASTER_KEY }]);
// A made-up secret: "whsec_" and 32 random bytes in base64.
const SECRET = `whsec_${btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))))}`;
const owner = { type: "user", id: "usr_00000000000000000000000a", role: "owner" } as const;

const testEnv = {
  ...env,
  ENV: "test",
  SITE_URL: BASE_URL,
  BETTER_AUTH_SECRET: AUTH_SECRET,
  MASTER_KEY,
} as unknown as Env;
const db = () => createDb(env.DB);
const app = createApp();

function toBase64(bytes: ArrayBuffer): string {
  return btoa(String.fromCharCode(...new Uint8Array(bytes)));
}

/** Signs the way Svix does, from the Svix documentation: the text is `id.timestamp.body`. */
async function sign(secret: string, id: string, timestamp: string, body: string) {
  const raw = atob(secret.slice("whsec_".length));
  const keyBytes = Uint8Array.from(raw, (char) => char.charCodeAt(0));
  const key = await crypto.subtle.importKey(
    "raw",
    keyBytes,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(`${id}.${timestamp}.${body}`),
  );
  return `v1,${toBase64(signature)}`;
}

async function send(
  event: unknown,
  options: { secret?: string; timestamp?: string; signature?: string; raw?: string } = {},
) {
  const body = options.raw ?? JSON.stringify(event);
  const id = "msg_made_up_1";
  const timestamp = options.timestamp ?? String(Math.floor(Date.now() / 1000));
  const signature =
    options.signature ?? (await sign(options.secret ?? SECRET, id, timestamp, body));
  return app.request(
    "/webhooks/resend",
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "svix-id": id,
        "svix-timestamp": timestamp,
        "svix-signature": signature,
      },
      body,
    },
    testEnv,
  );
}

async function addReader(email: string, status = "confirmed") {
  await db()
    .insert(subscribers)
    .values({ email, status: status as "confirmed", requestedAt: new Date() });
}
const statusOf = async (email: string) =>
  (await db().select().from(subscribers).where(eq(subscribers.email, email)))[0]?.status;

async function signIn(email: string, role: "owner" | "editor") {
  await db().insert(user).values({ name: "Example Person", email, emailVerified: true, role });
  const outbox = createTestOutbox({ ENV: "test" });
  const auth = createAuth({ db: db(), email: outbox, secret: AUTH_SECRET, baseURL: BASE_URL });
  const headers = new Headers({ origin: BASE_URL, host: "localhost:8787" });
  await auth.api.signInMagicLink({ body: { email }, headers });
  const url = outbox.messages.at(-1)?.text.match(/https?:\/\/\S+/)?.[0] ?? "";
  const token = new URL(url || BASE_URL).searchParams.get("token") ?? "";
  const response = await auth.api.magicLinkVerify({ query: { token }, headers, asResponse: true });
  return response.headers
    .getSetCookie()
    .map((line) => line.split(";")[0])
    .filter((pair) => pair?.includes("session_token"))
    .join("; ");
}

const settings = (cookie: string, method: string, body?: unknown) =>
  app.request(
    `${BASE_URL}/api/v1/settings/email/webhook`,
    {
      method,
      headers: { cookie, ...(body === undefined ? {} : { "content-type": "application/json" }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    },
    testEnv,
  );

beforeEach(async () => {
  await resetDatabase();
  await saveResendWebhookSecret(db(), RING, owner, SECRET);
});

describe("verifyWebhook", () => {
  // The example in the Svix documentation, so the check is not only tested against our own signing.
  const known = {
    secret: "whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw",
    id: "msg_p5jXN8AQM9LWM0D4loKWxJek",
    timestamp: "1614265330",
    body: '{"test": 2432232314}',
    signature: "v1,g0hM9SsE+OTPJTGt/tmIKtSyZlE3uFJELVlNIOLJ1OE=",
  };
  const at = 1614265330 * 1000;

  it("accepts the signature from the Svix documentation", async () => {
    expect(await verifyWebhook(known.secret, known, known.body, at)).toBe(true);
  });

  it("accepts one good signature among several", async () => {
    const signature = `v1,AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA= ${known.signature}`;
    expect(await verifyWebhook(known.secret, { ...known, signature }, known.body, at)).toBe(true);
  });

  it("refuses a changed body, id, secret or version", async () => {
    expect(await verifyWebhook(known.secret, known, `${known.body} `, at)).toBe(false);
    expect(await verifyWebhook(known.secret, { ...known, id: "msg_other" }, known.body, at)).toBe(
      false,
    );
    expect(await verifyWebhook(SECRET, known, known.body, at)).toBe(false);
    const v2 = known.signature.replace("v1,", "v2,");
    expect(await verifyWebhook(known.secret, { ...known, signature: v2 }, known.body, at)).toBe(
      false,
    );
  });

  it("refuses a call older or newer than 5 minutes, and accepts one just inside", async () => {
    expect(await verifyWebhook(known.secret, known, known.body, at + 301_000)).toBe(false);
    expect(await verifyWebhook(known.secret, known, known.body, at - 301_000)).toBe(false);
    expect(await verifyWebhook(known.secret, known, known.body, at + 299_000)).toBe(true);
  });

  it("refuses a timestamp that is not a number, even when it is signed", async () => {
    const signature = await sign(SECRET, "msg_1", "abc", "{}");
    const headers = { id: "msg_1", timestamp: "abc", signature };
    expect(await verifyWebhook(SECRET, headers, "{}", Date.now())).toBe(false);
  });

  it("refuses an empty secret and a secret with another prefix, without an error", async () => {
    expect(await verifyWebhook("whsec_", known, known.body, at)).toBe(false);
    const otherPrefix = known.secret.replace("whsec_", "wrong_");
    expect(await verifyWebhook(otherPrefix, known, known.body, at)).toBe(false);
  });

  it("refuses a secret without whsec_, bad base64 and a timestamp that is not a number", async () => {
    expect(await verifyWebhook("MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw", known, known.body, at)).toBe(
      false,
    );
    expect(await verifyWebhook("whsec_!!!", known, known.body, at)).toBe(false);
    expect(await verifyWebhook(known.secret, { ...known, timestamp: "abc" }, known.body, at)).toBe(
      false,
    );
  });
});

describe("POST /webhooks/resend", () => {
  it("refuses a call with a wrong signature and changes nothing", async () => {
    await addReader("reader@example.test");
    const event = { type: "email.complained", data: { to: ["reader@example.test"] } };
    const res = await send(event, { secret: "whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw" });
    expect(res.status).toBe(401);
    expect(await statusOf("reader@example.test")).toBe("confirmed");
  });

  it("refuses a call with no signature headers and an old timestamp", async () => {
    await addReader("reader@example.test");
    const event = { type: "email.complained", data: { to: ["reader@example.test"] } };
    expect((await send(event, { signature: "" })).status).toBe(401);
    expect((await send(event, { timestamp: "1000000000" })).status).toBe(401);
    expect(await statusOf("reader@example.test")).toBe("confirmed");
  });

  it("answers 503 and does nothing when no secret is saved", async () => {
    await db().delete(secrets);
    const res = await send({ type: "email.complained", data: { to: ["a@example.test"] } });
    expect(res.status).toBe(503);
  });

  it("marks a reader complained after a spam complaint", async () => {
    await addReader("reader@example.test");
    const res = await send({ type: "email.complained", data: { to: ["Reader@Example.test"] } });
    expect(res.status).toBe(200);
    expect(await statusOf("reader@example.test")).toBe("complained");
  });

  it("marks a reader bounced after a permanent bounce, not a temporary one", async () => {
    await addReader("hard@example.test");
    await addReader("soft@example.test");
    await send({
      type: "email.bounced",
      data: { to: ["hard@example.test"], bounce: { type: "Permanent" } },
    });
    await send({
      type: "email.bounced",
      data: { to: ["soft@example.test"], bounce: { type: "Temporary" } },
    });
    expect(await statusOf("hard@example.test")).toBe("bounced");
    expect(await statusOf("soft@example.test")).toBe("confirmed");
  });

  it("does not treat a bounce with no type as permanent", async () => {
    await addReader("reader@example.test");
    await send({ type: "email.bounced", data: { to: ["reader@example.test"] } });
    expect(await statusOf("reader@example.test")).toBe("confirmed");
  });

  it("marks a reader unsubscribed when the contact is unsubscribed in Resend", async () => {
    await addReader("reader@example.test");
    await send({
      type: "contact.updated",
      data: { email: "reader@example.test", unsubscribed: true },
    });
    expect(await statusOf("reader@example.test")).toBe("unsubscribed");
  });

  it("never adds a reader back when Resend says they are subscribed again", async () => {
    await addReader("gone@example.test", "unsubscribed");
    await send({
      type: "contact.updated",
      data: { email: "gone@example.test", unsubscribed: false },
    });
    expect(await statusOf("gone@example.test")).toBe("unsubscribed");
  });

  it("does not remove a reader when the contact is updated and still subscribed", async () => {
    await addReader("reader@example.test");
    await send({
      type: "contact.updated",
      data: { email: "reader@example.test", unsubscribed: false },
    });
    await send({ type: "contact.updated", data: { email: "reader@example.test" } });
    expect(await statusOf("reader@example.test")).toBe("confirmed");
  });

  it("clears the confirm link of a reader who leaves before confirming", async () => {
    await db()
      .insert(subscribers)
      .values({
        email: "reader@example.test",
        status: "pending",
        tokenHash: "a".repeat(64),
        tokenExpiresAt: new Date(Date.now() + 3_600_000),
        requestedAt: new Date(),
      });
    await send({ type: "email.complained", data: { to: ["reader@example.test"] } });
    const [row] = await db().select().from(subscribers);
    expect(row?.status).toBe("complained");
    expect(row?.tokenHash).toBeNull();
    expect(row?.tokenExpiresAt).toBeNull();
  });

  it("keeps the first reason when a reader who left is reported again", async () => {
    await addReader("reader@example.test");
    await send({
      type: "contact.updated",
      data: { email: "reader@example.test", unsubscribed: true },
    });
    await send({ type: "email.complained", data: { to: ["reader@example.test"] } });
    expect(await statusOf("reader@example.test")).toBe("unsubscribed");
  });

  it("also removes a reader who has not confirmed yet", async () => {
    await addReader("reader@example.test", "pending");
    await send({ type: "email.complained", data: { to: ["reader@example.test"] } });
    expect(await statusOf("reader@example.test")).toBe("complained");
  });

  it("ignores other events and unknown addresses, and answers 200", async () => {
    await addReader("reader@example.test");
    for (const event of [
      { type: "email.opened", data: { to: ["reader@example.test"] } },
      { type: "email.delivered", data: { to: ["reader@example.test"] } },
      { type: "email.complained", data: { to: ["nobody@example.test"] } },
      { type: "email.complained", data: {} },
      { type: "contact.updated", data: { email: 5, unsubscribed: true } },
    ]) {
      expect((await send(event)).status).toBe(200);
    }
    expect(await statusOf("reader@example.test")).toBe("confirmed");
  });

  it("writes an activity entry with the subscriber ID and no address", async () => {
    await addReader("reader@example.test");
    await send({ type: "email.complained", data: { to: ["reader@example.test"] } });
    const entries = await db().select().from(activityEntries);
    const entry = entries.find((item) => item.action === "subscriber.complained");
    const [row] = await db().select().from(subscribers);
    expect(entry?.targetId).toBe(row?.id);
    expect(JSON.stringify(entries)).not.toContain("reader@example.test");
  });

  it("answers 400 for a signed body that is not JSON, and 413 for a huge one", async () => {
    expect((await send(null, { raw: "not json" })).status).toBe(400);
    expect((await send(null, { raw: "x".repeat(300_000) })).status).toBe(413);
  });
});

describe("saving the webhook secret", () => {
  it("is not connected on a new site", async () => {
    await db().delete(secrets);
    const cookie = await signIn("owner@example.test", "owner");
    const res = await settings(cookie, "GET");
    expect(await res.json()).toEqual({ connected: false, secretLastFour: "" });
  });

  it("saves the secret encrypted and shows only its last 4 characters", async () => {
    await db().delete(secrets);
    const cookie = await signIn("owner@example.test", "owner");
    const res = await settings(cookie, "PUT", { signingSecret: SECRET });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ connected: true, secretLastFour: SECRET.slice(-4) });
    const [row] = await db().select().from(secrets).where(eq(secrets.name, "resend.webhookSecret"));
    expect(JSON.stringify(row)).not.toContain(SECRET);
    expect((await send({ type: "email.opened", data: {} })).status).toBe(200);
  });

  it("refuses a value that does not look like a signing secret", async () => {
    const cookie = await signIn("owner@example.test", "owner");
    for (const value of ["", "re_apikey", "whsec_", "whsec_short", "whsec_has spaces here!!!!"]) {
      const res = await settings(cookie, "PUT", { signingSecret: value });
      expect(res.status).toBe(400);
    }
  });

  it("is for the owner only", async () => {
    const cookie = await signIn("editor@example.test", "editor");
    expect(
      (await settings(cookie, "PUT", { signingSecret: SECRET })).status,
    ).toBeGreaterThanOrEqual(403);
    expect((await settings(cookie, "GET")).status).toBeGreaterThanOrEqual(403);
  });
});
