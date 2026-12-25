import { describe, expect, it } from "vitest";
import { createResendProvider } from "./index";

const message = {
  to: "reader@example.com",
  subject: "Hello",
  text: "Hello.",
  idempotencyKey: "key-1",
};
const bodyOf = async (extra: Record<string, unknown>) => {
  let body = "";
  const fetchFn = (async (_url: string, init: RequestInit) => {
    body = String(init.body);
    return new Response("{}", { status: 200 });
  }) as unknown as typeof fetch;
  await createResendProvider({ apiKey: "k", from: "a@example.com", fetch: fetchFn }).send({
    ...message,
    ...extra,
  });
  return JSON.parse(body) as Record<string, unknown>;
};

describe("mail headers", () => {
  it("are sent to Resend when the message has them", async () => {
    const headers = { "List-Unsubscribe": "<https://example.com/u/1>" };
    expect((await bodyOf({ headers })).headers).toEqual(headers);
  });

  it("are left out when there are none", async () => {
    expect("headers" in (await bodyOf({}))).toBe(false);
  });
});
