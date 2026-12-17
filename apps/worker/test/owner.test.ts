import { env } from "cloudflare:test";
import { beforeEach, describe, expect, it } from "vitest";
import { planOwner } from "../../../packages/create-altpress/src/owner";
import { makeSecrets } from "../../../packages/create-altpress/src/secrets";
import { createKeyRing } from "../../../packages/crypto/src";
import { createApp } from "../src/app";
import { resetDatabase } from "./migrate";

// The setup command makes the first owner and the first sign-in link with plain SQL.
// These tests prove that Better Auth accepts what it makes, so a library update that changes
// how it stores a link breaks a test here, not a new site.

const SITE_URL = "https://example.test";
const app = createApp();
const bindings = {
  ...env,
  ENV: "test",
  SITE_URL,
  BETTER_AUTH_SECRET: "made-up-test-secret-that-is-long-enough-123456",
} as unknown as Env;

const call = (request: Request) =>
  app.fetch(request, bindings, { waitUntil() {}, passThroughOnException() {} } as never);

async function setUp(now = Date.now()) {
  const plan = await planOwner({
    email: "Owner@Example.test",
    name: "Example Owner",
    siteUrl: SITE_URL,
    now,
  });
  for (const statement of plan.statements) {
    await env.DB.prepare(statement.sql)
      .bind(...statement.params)
      .run();
  }
  return plan;
}

beforeEach(resetDatabase);

describe("first owner from the setup command", () => {
  it("makes an owner account", async () => {
    await setUp();
    const row = await env.DB.prepare('SELECT email, role, email_verified FROM "user"').first();
    expect(row).toEqual({ email: "owner@example.test", role: "owner", email_verified: 1 });
  });

  it("gives a sign-in link that signs the owner in once", async () => {
    const plan = await setUp();
    const first = await call(new Request(plan.signInLink));
    expect(first.status).toBe(302);
    expect(first.headers.get("location")).toContain("/admin/");
    expect(first.headers.get("set-cookie")).toContain("session_token");

    const again = await call(new Request(plan.signInLink));
    expect(again.headers.get("set-cookie") ?? "").not.toContain("session_token");
    expect(again.headers.get("location") ?? "").toContain("error=");
  });

  it("does not store the token itself", async () => {
    const plan = await setUp();
    const token = new URL(plan.signInLink).searchParams.get("token") ?? "";
    expect(token.length).toBeGreaterThanOrEqual(32);
    const rows = await env.DB.prepare("SELECT identifier, value FROM verification").all();
    expect(JSON.stringify(rows.results)).not.toContain(token);
  });

  it("stops working after 15 minutes", async () => {
    const plan = await setUp(Date.now() - 16 * 60 * 1000);
    const response = await call(new Request(plan.signInLink));
    expect(response.headers.get("set-cookie") ?? "").not.toContain("session_token");
    expect(response.headers.get("location") ?? "").toContain("error=");
  });

  it("saves the session without an IP address", async () => {
    const plan = await setUp();
    await call(new Request(plan.signInLink));
    const row = await env.DB.prepare("SELECT ip_address, user_agent FROM session").first();
    expect(row).toEqual({ ip_address: null, user_agent: null });
  });
});

describe("secrets from the setup command", () => {
  it("are keys that the key ring accepts", () => {
    const secrets = makeSecrets();
    expect(() => createKeyRing([{ version: 1, key: secrets.MASTER_KEY }])).not.toThrow();
  });
});
