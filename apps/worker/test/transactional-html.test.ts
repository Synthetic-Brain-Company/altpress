import { env } from "cloudflare:test";
import { saveEmailSettings } from "@altpress/core";
import { createKeyRing } from "@altpress/crypto";
import { createDb } from "@altpress/db";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { outboxFor } from "../src/email";
import { resetDatabase } from "./migrate";

// Every mail to a reader or the owner also has a styled HTML version (D-182). The plain text stays.
const key32 = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
const MASTER_KEY = key32();
const SITE = "https://news.example.test";
const testEnv = {
  ...env,
  ENV: "test",
  SITE_URL: SITE,
  MASTER_KEY,
  FINGERPRINT_KEY: key32(),
  BETTER_AUTH_SECRET: "made-up-test-secret-that-is-long-enough-123456",
} as unknown as Env;
const owner = { type: "user", id: "usr_00000000000000000000000a", role: "owner" } as const;
const mails = () => outboxFor({ ENV: "test" }).messages;

beforeEach(async () => {
  await resetDatabase();
  outboxFor({ ENV: "test" }).clear();
});

describe("mail to readers has an HTML version", () => {
  it("the sign-up confirm email has a button, the postal address and a stop link", async () => {
    await saveEmailSettings(
      createDb(env.DB),
      createKeyRing([{ version: 1, key: MASTER_KEY }]),
      owner,
      {
        postalAddress: "1 Example Road\nTown, 12345",
      },
    );
    await createApp().request(
      "/subscribe",
      {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ email: "reader@example.test" }),
      },
      testEnv,
    );
    const [mail] = mails();
    expect(mail?.html).toContain("Confirm my subscription");
    expect(mail?.html).toContain(`href="${SITE}/confirm/`);
    expect(mail?.html).toContain("1 Example Road");
    expect(mail?.html).toContain(`href="${SITE}/unsubscribe/`);
    expect(mail?.text.startsWith("Open this link to confirm your subscription to ")).toBe(true);
  });

  it("the sign-in email has a button and keeps the link in the plain text", async () => {
    const { user } = await import("@altpress/db");
    await createDb(env.DB).insert(user).values({
      name: "Example Owner",
      email: "owner@example.test",
      emailVerified: true,
      role: "owner",
    });
    await createApp().fetch(
      new Request(`${SITE}/auth/sign-in/magic-link`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: SITE },
        body: JSON.stringify({ email: "owner@example.test" }),
      }),
      testEnv,
      { waitUntil() {}, passThroughOnException() {} } as never,
    );
    const [mail] = mails();
    expect(mail?.html).toContain("Sign in");
    expect(mail?.html).toContain(`href="${SITE}/auth/magic-link/verify`);
    expect(mail?.text).toContain(`${SITE}/auth/magic-link/verify`);
  });
});
