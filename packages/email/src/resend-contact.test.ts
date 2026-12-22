import { describe, expect, it } from "vitest";
import { createResendAdmin, EmailError } from "./index";

type Call = { url: string; init: RequestInit };

function fakeFetch(respond: (call: Call, index: number) => Response) {
  const calls: Call[] = [];
  const fetchFn = async (input: string | URL | Request, init?: RequestInit) => {
    const call = { url: String(input), init: init ?? {} };
    calls.push(call);
    return respond(call, calls.length - 1);
  };
  return { calls, fetchFn: fetchFn as typeof fetch };
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

describe("addContact", () => {
  it("makes the contact and puts it in the segment in one call, without touching unsubscribed", async () => {
    const { calls, fetchFn } = fakeFetch(() => json({ object: "contact", id: "c1" }));
    await createResendAdmin({ apiKey: "re_secretkey", fetch: fetchFn }).addContact(
      "reader@example.test",
      "seg_1",
    );
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe("https://api.resend.com/contacts");
    expect(calls[0]?.init.method).toBe("POST");
    expect(JSON.parse(String(calls[0]?.init.body))).toEqual({
      email: "reader@example.test",
      segments: [{ id: "seg_1" }],
    });
    const headers = (calls[0]?.init.headers ?? {}) as Record<string, string>;
    expect(headers.authorization).toBe("Bearer re_secretkey");
  });

  it("only adds the segment when the contact is already there (409)", async () => {
    const { calls, fetchFn } = fakeFetch((_call, index) =>
      index === 0 ? json({ name: "validation_error" }, 409) : json({ id: "seg_1" }),
    );
    await createResendAdmin({ apiKey: "re_k", fetch: fetchFn }).addContact(
      "a+b@example.test",
      "seg_1",
    );
    expect(calls).toHaveLength(2);
    expect(calls[1]?.url).toBe(
      "https://api.resend.com/contacts/a%2Bb%40example.test/segments/seg_1",
    );
    expect(calls[1]?.init.method).toBe("POST");
  });

  it("does not hide other refusals", async () => {
    const { calls, fetchFn } = fakeFetch(() => json({}, 422));
    const error = await createResendAdmin({ apiKey: "re_k", fetch: fetchFn })
      .addContact("reader@example.test", "seg_1")
      .catch((e) => e);
    expect(error).toBeInstanceOf(EmailError);
    expect(error.retryable).toBe(false);
    expect(calls).toHaveLength(1);
  });

  it("marks a rate limit as worth a retry and keeps the address out of the message", async () => {
    const { fetchFn } = fakeFetch(() => json({}, 429));
    const error = await createResendAdmin({ apiKey: "re_k", fetch: fetchFn })
      .addContact("reader@example.test", "seg_1")
      .catch((e) => e);
    expect(error.retryable).toBe(true);
    expect(error.message).not.toContain("reader@example.test");
  });

  it("refuses a segment ID with odd characters before calling Resend", async () => {
    const { calls, fetchFn } = fakeFetch(() => json({}));
    const error = await createResendAdmin({ apiKey: "re_k", fetch: fetchFn })
      .addContact("reader@example.test", "../x")
      .catch((e) => e);
    expect(error).toBeInstanceOf(EmailError);
    expect(error.code).toBe("invalid_input");
    expect(calls).toHaveLength(0);
  });
});
