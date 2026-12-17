import { env } from "cloudflare:test";
import { createDb, user } from "@altpress/db";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { outboxFor } from "../src/email";
import { resetDatabase } from "./migrate";

const SITE_URL = "http://localhost:8787";
const app = createApp();

/** The bindings a real site has. Secrets are made up. */
const testEnv = (extra: Record<string, unknown> = {}) =>
  ({
    ...env,
    ENV: "test",
    SITE_URL,
    BETTER_AUTH_SECRET: "made-up-test-secret-that-is-long-enough-123456",
    ...extra,
  }) as unknown as Env;

const call = (request: Request, bindings: Env = testEnv()) =>
  app.fetch(request, bindings, { waitUntil() {}, passThroughOnException() {} } as never);

beforeEach(async () => {
  await resetDatabase();
  outboxFor({ ENV: "test" }).clear();
});

describe("API", () => {
  it("answers the health check", async () => {
    const response = await call(new Request(`${SITE_URL}/api/v1/health`));
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("application/json");
    expect(await response.json()).toEqual({ ok: true });
  });

  it("answers an unknown API path with the standard error", async () => {
    for (const method of ["GET", "POST", "DELETE"]) {
      const response = await call(new Request(`${SITE_URL}/api/v1/nothing-here`, { method }));
      expect(response.status, method).toBe(404);
      expect(await response.json()).toEqual({
        error: {
          code: "not_found",
          message: "There is no API route at this path. Check the address.",
          field: null,
        },
      });
    }
  });
});

describe("sign-in at /auth", () => {
  async function addOwner(email = "owner@example.com") {
    const [row] = await createDb(env.DB)
      .insert(user)
      .values({ name: "Example Owner", email, emailVerified: true, role: "owner" })
      .returning();
    return row as typeof user.$inferSelect;
  }

  const askForLink = (email: string, url = `${SITE_URL}/auth/sign-in/magic-link`, bindings?: Env) =>
    call(
      new Request(url, {
        method: "POST",
        headers: { "content-type": "application/json", origin: SITE_URL },
        body: JSON.stringify({ email }),
      }),
      bindings,
    );

  it("signs a person in from the link in the email", async () => {
    const owner = await addOwner();
    const asked = await askForLink(owner.email);
    expect(asked.status).toBe(200);

    const [message] = outboxFor({ ENV: "test" }).messages;
    expect(message?.to).toBe(owner.email);
    const link = message?.text.match(/https?:\/\/\S+/)?.[0] ?? "";
    expect(link.startsWith(`${SITE_URL}/auth/magic-link/verify`)).toBe(true);

    const opened = await call(new Request(link));
    const cookie = opened.headers
      .getSetCookie()
      .map((line) => line.split(";")[0])
      .join("; ");
    expect(cookie).toContain("session_token");

    const current = await call(
      new Request(`${SITE_URL}/auth/get-session`, { headers: { cookie } }),
    );
    expect(current.status).toBe(200);
    const body = (await current.json()) as { user: { id: string } };
    expect(body.user.id).toBe(owner.id);
  });

  it("builds the link from SITE_URL, never from the Host header of the request", async () => {
    const owner = await addOwner();
    await askForLink(owner.email, "https://evil.example/auth/sign-in/magic-link");
    const text = outboxFor({ ENV: "test" }).messages[0]?.text ?? "";
    expect(text).toContain(`${SITE_URL}/auth/magic-link/verify`);
    expect(text).not.toContain("evil.example");
  });

  it("says so, in the standard error, when the site is not set up for sign-in", async () => {
    for (const missing of ["SITE_URL", "BETTER_AUTH_SECRET"]) {
      const response = await askForLink(
        "owner@example.com",
        undefined,
        testEnv({ [missing]: undefined }),
      );
      expect(response.status, missing).toBe(500);
      const body = (await response.json()) as { error: { code: string; message: string } };
      expect(body.error.code).toBe("internal_error");
      expect(body.error.message).toContain(missing);
    }
  });

  it("cannot use the test outbox outside ENV=test", async () => {
    const owner = await addOwner();
    const response = await askForLink(owner.email, undefined, testEnv({ ENV: "production" }));
    expect(response.status).toBeGreaterThanOrEqual(400);
    expect(outboxFor({ ENV: "test" }).messages).toHaveLength(0);
    expect(() => outboxFor({ ENV: "production" })).toThrow(/ENV=test/);
  });
});
