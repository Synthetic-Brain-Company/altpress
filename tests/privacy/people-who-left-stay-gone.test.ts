import { env } from "cloudflare:test";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../../apps/worker/src/app";
import { outboxFor } from "../../apps/worker/src/email";
import { resetDatabase } from "../../apps/worker/test/migrate";
import { importSubscribers } from "../../packages/core/src/index";
import { createDb, eq, subscribers } from "../../packages/db/src/index";

// CLAUDE.md > Hard rule 4: a person who unsubscribed, bounced or complained is never put back.
// Not by the sign-up form, an import, the confirm page or the email-choices page.

const testEnv = {
  ...env,
  ENV: "test",
  SITE_URL: "https://news.example.test",
  FINGERPRINT_KEY: btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))),
} as unknown as Env;
const app = createApp();
const db = () => createDb(env.DB);
const OWNER = { type: "user", id: "usr_00000000000000000000000a", role: "owner" } as const;

const form = (path: string, body: Record<string, string>) =>
  app.request(
    path,
    {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(body),
    },
    testEnv,
  );

beforeEach(async () => {
  await resetDatabase();
  outboxFor(testEnv).clear();
});

describe.each(["unsubscribed", "bounced", "complained"] as const)(
  "a person who is %s",
  (status) => {
    const email = `${status}@example.test`;
    const row = async () =>
      (await db().select().from(subscribers).where(eq(subscribers.email, email)))[0];

    beforeEach(async () => {
      await db()
        .insert(subscribers)
        .values({ email, status, requestedAt: new Date(0), tokenHash: null });
    });

    it("is not put back by the sign-up form, and gets no email", async () => {
      const res = await form("/subscribe", { email });
      expect(res.status).toBe(200);
      expect(outboxFor(testEnv).messages).toHaveLength(0);
      expect((await row())?.status).toBe(status);
      expect((await row())?.tokenHash).toBeNull();
    });

    it("is not put back by an import, and the others in it still come in", async () => {
      const result = await importSubscribers(db(), OWNER, {
        source: "csv",
        people: [{ email }, { email: "new@example.test" }],
      });
      expect(result.added).toBe(1);
      expect((await row())?.status).toBe(status);
      expect(outboxFor(testEnv).messages).toHaveLength(0);
    });

    it("is not sent a link to the email-choices page", async () => {
      const res = await form("/preferences", { email });
      expect(res.status).toBe(200);
      expect(outboxFor(testEnv).messages).toHaveLength(0);
      expect((await row())?.status).toBe(status);
    });

    it("is not confirmed by an old confirm link", async () => {
      const res = await app.request(
        "/confirm/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        { method: "POST" },
        testEnv,
      );
      expect(res.status).not.toBe(500);
      expect((await row())?.status).toBe(status);
    });
  },
);

describe("the other doors", () => {
  const code = (source: string) =>
    source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
  const agents = import.meta.glob("../../packages/{agents,mcp}/src/*.ts", {
    query: "?raw",
    import: "default",
    eager: true,
  }) as Record<string, string>;

  it("never give an agent or an MCP tool a way to load subscribers", () => {
    expect(Object.keys(agents).length).toBeGreaterThan(0);
    for (const [name, source] of Object.entries(agents)) {
      expect(code(source), name).not.toMatch(
        /importSubscribers|\.insert\(subscribers\)|\.update\(subscribers\)|status:\s*["']confirmed["']/,
      );
    }
  });
});
