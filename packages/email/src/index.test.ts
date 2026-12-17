import { describe, expect, it } from "vitest";
import { createResendProvider, createTestOutbox, EmailError, type EmailMessage } from "./index";

const message: EmailMessage = {
  to: "reader@example.com",
  subject: "Your sign-in link",
  text: "Open this link to sign in.",
  idempotencyKey: "magic-link-1",
};

type Call = { url: string; init: RequestInit };

function fakeFetch(respond: () => Response) {
  const calls: Call[] = [];
  const fetchFn = async (input: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(input), init: init ?? {} });
    return respond();
  };
  return { calls, fetchFn: fetchFn as typeof fetch };
}

const ok = () => new Response(JSON.stringify({ id: "em_123" }), { status: 200 });

describe("test outbox", () => {
  it("keeps each message so a test can read it", async () => {
    const outbox = createTestOutbox({ ENV: "test" });
    await outbox.send(message);
    await outbox.send({ ...message, to: "second@example.com", idempotencyKey: "magic-link-2" });
    expect(outbox.messages.map((m) => m.to)).toEqual(["reader@example.com", "second@example.com"]);
    outbox.clear();
    expect(outbox.messages).toEqual([]);
  });

  it("refuses to exist unless ENV is test", () => {
    for (const env of [
      {},
      { ENV: "production" },
      { ENV: "staging" },
      { ENV: "TEST" },
      { ENV: "" },
    ]) {
      expect(() => createTestOutbox(env), JSON.stringify(env)).toThrow(/ENV=test/);
    }
  });

  it("does not let a test change the stored messages from outside", async () => {
    const outbox = createTestOutbox({ ENV: "test" });
    const copy = { ...message };
    await outbox.send(copy);
    copy.to = "changed@example.com";
    expect(outbox.messages[0]?.to).toBe("reader@example.com");
  });
});

describe("Resend provider", () => {
  it("posts the message to Resend with the key and an idempotency key", async () => {
    const { calls, fetchFn } = fakeFetch(ok);
    const provider = createResendProvider({
      apiKey: "re_made_up_key",
      from: "Writer <hello@example.com>",
      fetch: fetchFn,
    });
    await provider.send({ ...message, html: "<p>Open this link to sign in.</p>" });

    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe("https://api.resend.com/emails");
    expect(calls[0]?.init.method).toBe("POST");
    const headers = new Headers(calls[0]?.init.headers);
    expect(headers.get("authorization")).toBe("Bearer re_made_up_key");
    expect(headers.get("idempotency-key")).toBe("magic-link-1");
    expect(headers.get("content-type")).toBe("application/json");
    expect(JSON.parse(String(calls[0]?.init.body))).toEqual({
      from: "Writer <hello@example.com>",
      to: ["reader@example.com"],
      subject: "Your sign-in link",
      text: "Open this link to sign in.",
      html: "<p>Open this link to sign in.</p>",
    });
  });

  it("leaves out html when there is none", async () => {
    const { calls, fetchFn } = fakeFetch(ok);
    await createResendProvider({ apiKey: "k", from: "a@example.com", fetch: fetchFn }).send(
      message,
    );
    expect(JSON.parse(String(calls[0]?.init.body))).not.toHaveProperty("html");
  });

  it("marks a rate limit or a Resend outage as safe to retry", async () => {
    for (const status of [429, 500, 502, 503]) {
      const { fetchFn } = fakeFetch(() => new Response("{}", { status }));
      const provider = createResendProvider({ apiKey: "k", from: "a@example.com", fetch: fetchFn });
      const error = await provider.send(message).catch((e: unknown) => e);
      expect(error, String(status)).toBeInstanceOf(EmailError);
      expect(error).toMatchObject({ code: "provider_error", retryable: true, status });
    }
  });

  it("marks a refused message as not safe to retry", async () => {
    for (const status of [400, 401, 403, 422]) {
      const { fetchFn } = fakeFetch(() => new Response("{}", { status }));
      const provider = createResendProvider({ apiKey: "k", from: "a@example.com", fetch: fetchFn });
      const error = await provider.send(message).catch((e: unknown) => e);
      expect(error, String(status)).toMatchObject({
        code: "provider_error",
        retryable: false,
        status,
      });
    }
  });

  it("marks a network failure as safe to retry", async () => {
    const fetchFn = (async () => {
      throw new TypeError("network down");
    }) as typeof fetch;
    const provider = createResendProvider({ apiKey: "k", from: "a@example.com", fetch: fetchFn });
    const error = await provider.send(message).catch((e: unknown) => e);
    expect(error).toMatchObject({ code: "provider_error", retryable: true, status: null });
  });

  it("never puts the key, the address or the message in an error", async () => {
    const { fetchFn } = fakeFetch(
      () =>
        new Response(JSON.stringify({ message: "bad to: reader@example.com" }), { status: 422 }),
    );
    const provider = createResendProvider({
      apiKey: "re_made_up_key",
      from: "a@example.com",
      fetch: fetchFn,
    });
    const error = (await provider.send(message).catch((e: unknown) => e)) as EmailError;
    const text = `${error.message} ${JSON.stringify(error)}`;
    for (const secret of [
      "re_made_up_key",
      "reader@example.com",
      "Open this link",
      "magic-link-1",
    ]) {
      expect(text, secret).not.toContain(secret);
    }
  });

  it("refuses a message with no idempotency key before it calls Resend", async () => {
    const { calls, fetchFn } = fakeFetch(ok);
    const provider = createResendProvider({ apiKey: "k", from: "a@example.com", fetch: fetchFn });
    const error = await provider.send({ ...message, idempotencyKey: "" }).catch((e: unknown) => e);
    expect(error).toMatchObject({ code: "invalid_input" });
    expect(calls).toHaveLength(0);
  });

  it("refuses to be made without a key or a sender", () => {
    expect(() => createResendProvider({ apiKey: "", from: "a@example.com" })).toThrow(EmailError);
    expect(() => createResendProvider({ apiKey: "k", from: "" })).toThrow(EmailError);
  });
});
