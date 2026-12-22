import { env } from "cloudflare:test";
import { createDb, eq, subscribers } from "@altpress/db";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { outboxFor } from "../src/email";
import { resetDatabase } from "./migrate";

const testEnv = {
  ...env,
  ENV: "test",
  SITE_URL: "https://news.example.test",
} as unknown as Env;
const app = createApp();
const db = () => createDb(env.DB);

const form = (email: string, extra: Record<string, string> = {}) =>
  app.request(
    "/subscribe",
    {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ email, ...extra }),
    },
    testEnv,
  );

const json = (body: unknown) =>
  app.request(
    "/subscribe",
    {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify(body),
    },
    testEnv,
  );

/** The token in the last confirm email. */
function lastToken(): string {
  const mail = outboxFor(testEnv).messages.at(-1);
  const token = mail?.text.match(/\/confirm\/([A-Za-z0-9_-]{32})/)?.[1];
  if (!token) throw new Error("no confirm link in the last email");
  return token;
}

const confirm = (token: string) => app.request(`/confirm/${token}`, { method: "POST" }, testEnv);

beforeEach(async () => {
  await resetDatabase();
  outboxFor(testEnv).clear();
});

describe("POST /subscribe", () => {
  it("saves the person as pending and sends one confirm email with a link on the site address", async () => {
    const res = await form("Reader@Example.test ");
    expect(res.status).toBe(200);
    expect(await res.text()).toContain("Check your email");
    const [row] = await db().select().from(subscribers);
    expect(row?.email).toBe("reader@example.test");
    expect(row?.status).toBe("pending");
    const mails = outboxFor(testEnv).messages;
    expect(mails).toHaveLength(1);
    expect(mails[0]?.to).toBe("reader@example.test");
    expect(mails[0]?.text).toContain("https://news.example.test/confirm/");
  });

  it("stores only a hash of the token", async () => {
    await form("reader@example.test");
    const token = lastToken();
    const [row] = await db().select().from(subscribers);
    expect(row?.tokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(row)).not.toContain(token);
  });

  it("answers JSON when asked, and rejects a bad address with the field", async () => {
    expect(await (await json({ email: "reader@example.test" })).json()).toEqual({ ok: true });
    const bad = await json({ email: "nope" });
    expect(bad.status).toBe(400);
    expect(await bad.json()).toMatchObject({ error: { code: "invalid_input", field: "email" } });
  });

  it("rejects a body it cannot read", async () => {
    const res = await app.request(
      "/subscribe",
      { method: "POST", headers: { "content-type": "text/plain" }, body: "x" },
      testEnv,
    );
    expect(res.status).toBe(400);
  });

  it("answers a bot that fills the hidden field the same way, and saves nothing", async () => {
    const res = await form("bot@example.test", { website: "http://spam.test" });
    expect(res.status).toBe(200);
    expect(await db().select().from(subscribers)).toHaveLength(0);
    expect(outboxFor(testEnv).messages).toHaveLength(0);
  });

  it("sends a second email to a waiting person only after 10 minutes", async () => {
    await form("reader@example.test");
    await form("reader@example.test");
    expect(outboxFor(testEnv).messages).toHaveLength(1);
    await db()
      .update(subscribers)
      .set({ requestedAt: new Date(Date.now() - 11 * 60 * 1000) });
    await form("reader@example.test");
    expect(outboxFor(testEnv).messages).toHaveLength(2);
  });

  it("gives the same answer for a confirmed person and sends nothing", async () => {
    await form("reader@example.test");
    await confirm(lastToken());
    outboxFor(testEnv).clear();
    const res = await form("reader@example.test");
    expect(res.status).toBe(200);
    expect(await res.text()).toContain("Check your email");
    expect(outboxFor(testEnv).messages).toHaveLength(0);
  });

  it("never adds back a person who left", async () => {
    for (const status of ["unsubscribed", "bounced", "complained"] as const) {
      await resetDatabase();
      outboxFor(testEnv).clear();
      await db()
        .insert(subscribers)
        .values({
          email: "gone@example.test",
          status,
          requestedAt: new Date(0),
        });
      const res = await form("gone@example.test");
      expect(res.status, status).toBe(200);
      expect(outboxFor(testEnv).messages, status).toHaveLength(0);
      const [row] = await db().select().from(subscribers);
      expect(row?.status).toBe(status);
    }
  });

  it("lets the person try again at once when the email could not be sent", async () => {
    const broken = { ...testEnv, ENV: "production", MASTER_KEY: undefined } as unknown as Env;
    const res = await app.request(
      "/subscribe",
      {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify({ email: "reader@example.test" }),
      },
      broken,
      { exports: { ResendGate: { getByName: () => ({}) } } } as never,
    );
    expect(res.status).toBe(503);
    const [row] = await db().select().from(subscribers);
    expect(row?.requestedAt.getTime()).toBe(0);
  });

  it("writes the activity log without the address or the token", async () => {
    await form("reader@example.test");
    const { results } = await env.DB.prepare("select * from activity_entries").all();
    expect(JSON.stringify(results)).toContain("subscriber.requested");
    expect(JSON.stringify(results)).not.toContain("reader@example.test");
    expect(JSON.stringify(results)).not.toContain(lastToken());
  });
});

describe("the confirm link", () => {
  it("only shows a button on GET, so a mail scanner confirms nobody", async () => {
    await form("reader@example.test");
    const res = await app.request(`/confirm/${lastToken()}`, {}, testEnv);
    expect(res.status).toBe(200);
    expect(await res.text()).toContain("Confirm my subscription");
    const [row] = await db().select().from(subscribers);
    expect(row?.status).toBe("pending");
  });

  it("confirms on POST, clears the token, and works only once", async () => {
    await form("reader@example.test");
    const token = lastToken();
    const first = await confirm(token);
    expect(first.status).toBe(200);
    expect(await first.text()).toContain("You are subscribed");
    const [row] = await db().select().from(subscribers);
    expect(row?.status).toBe("confirmed");
    expect(row?.confirmedAt).toBeInstanceOf(Date);
    expect(row?.tokenHash).toBeNull();
    expect((await confirm(token)).status).toBe(404);
  });

  it("says an old link has expired", async () => {
    await form("reader@example.test");
    await db()
      .update(subscribers)
      .set({ tokenExpiresAt: new Date(Date.now() - 1000) });
    const res = await confirm(lastToken());
    expect(res.status).toBe(410);
    const [row] = await db().select().from(subscribers);
    expect(row?.status).toBe("pending");
  });

  it("does not confirm a person who left after they asked", async () => {
    await form("reader@example.test");
    await db()
      .update(subscribers)
      .set({ status: "unsubscribed" })
      .where(eq(subscribers.email, "reader@example.test"));
    expect((await confirm(lastToken())).status).toBe(404);
    const [row] = await db().select().from(subscribers);
    expect(row?.status).toBe("unsubscribed");
  });

  it("answers a made-up or badly shaped token with 404", async () => {
    expect((await confirm("a".repeat(32))).status).toBe(404);
    expect((await confirm("short")).status).toBe(404);
  });

  it("is never cached", async () => {
    const res = await app.request("/confirm/abc", {}, testEnv);
    expect(res.headers.get("cache-control")).toBe("no-store");
  });
});
