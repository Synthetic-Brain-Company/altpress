import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { outboxFor } from "../src/email";

// The route the browser tests use to read sign-in emails (D-144). It must not exist on a real site.

const app = createApp();
const as = (ENV: string) => ({ ...env, ENV }) as unknown as Env;

describe("GET /api/test/outbox", () => {
  it("shows the emails a test site sent, and only the ones in the fake outbox", async () => {
    const test = as("test");
    outboxFor(test).clear();
    await outboxFor(test).send({
      to: "reader@example.test",
      subject: "Hello",
      html: "<p>Hi</p>",
      text: "Hi",
      idempotencyKey: "key-1",
    });
    const res = await app.request("http://localhost/api/test/outbox", {}, test);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { messages: { to: string }[] };
    expect(body.messages.map((message) => message.to)).toEqual(["reader@example.test"]);
    outboxFor(test).clear();
  });

  it("answers 404 when the site is reached by any name but localhost", async () => {
    const test = as("test");
    outboxFor(test).clear();
    for (const host of [
      "https://news.example.test",
      "https://localhost.example.test",
      "http://10.0.0.5",
    ]) {
      const res = await app.request(`${host}/api/test/outbox`, {}, test);
      expect(res.status, host).toBe(404);
    }
  });

  it("answers 404 on a development or production site, and shows nothing", async () => {
    outboxFor(as("test")).clear();
    await outboxFor(as("test")).send({
      to: "secret@example.test",
      subject: "Hello",
      html: "<p>Hi</p>",
      text: "Hi",
      idempotencyKey: "key-1",
    });
    for (const mode of ["production", "development", "", "TEST", "testing"]) {
      const res = await app.request("http://localhost/api/test/outbox", {}, as(mode));
      expect(res.status, mode).toBe(404);
      expect(await res.text(), mode).not.toContain("secret@example.test");
    }
    const missing = await app.request("/api/test/outbox", {}, {
      ...env,
      ENV: undefined,
    } as unknown as Env);
    expect(missing.status).toBe(404);
    outboxFor(as("test")).clear();
  });
});
