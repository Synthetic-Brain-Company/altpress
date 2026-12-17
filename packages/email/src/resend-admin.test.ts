import { describe, expect, it } from "vitest";
import { createResendAdmin, EmailError } from "./index";

type Call = { url: string; init: RequestInit };

function fakeFetch(respond: (url: string) => Response) {
  const calls: Call[] = [];
  const fetchFn = async (input: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(input), init: init ?? {} });
    return respond(String(input));
  };
  return { calls, fetchFn: fetchFn as typeof fetch };
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

async function failure(promise: Promise<unknown>): Promise<EmailError> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(EmailError);
    return error as EmailError;
  }
  throw new Error("Expected a failure.");
}

describe("checkKey", () => {
  it("passes when Resend lists domains", async () => {
    const { calls, fetchFn } = fakeFetch(() => json({ object: "list", data: [] }));
    await createResendAdmin({ apiKey: "re_secretkey", fetch: fetchFn }).checkKey();
    expect(calls[0]?.url).toBe("https://api.resend.com/domains?limit=1");
    const headers = new Headers(calls[0]?.init.headers);
    expect(headers.get("authorization")).toBe("Bearer re_secretkey");
  });

  it("says a send-only key cannot be used here", async () => {
    const { fetchFn } = fakeFetch(() => json({ name: "restricted_api_key", message: "x" }, 401));
    const error = await failure(createResendAdmin({ apiKey: "re_k", fetch: fetchFn }).checkKey());
    expect(error.code).toBe("send_only_key");
    expect(error.retryable).toBe(false);
  });

  it("says a wrong key is wrong", async () => {
    const { fetchFn } = fakeFetch(() => json({ name: "validation_error" }, 401));
    const error = await failure(createResendAdmin({ apiKey: "re_k", fetch: fetchFn }).checkKey());
    expect(error.code).toBe("invalid_key");
  });

  it("marks rate limits and outages as worth a retry", async () => {
    for (const status of [429, 500, 503]) {
      const { fetchFn } = fakeFetch(() => json({}, status));
      const error = await failure(createResendAdmin({ apiKey: "re_k", fetch: fetchFn }).checkKey());
      expect(error.code).toBe("provider_error");
      expect(error.retryable).toBe(true);
    }
  });

  it("does not retry other refusals", async () => {
    const { fetchFn } = fakeFetch(() => json({}, 422));
    const error = await failure(createResendAdmin({ apiKey: "re_k", fetch: fetchFn }).checkKey());
    expect(error.retryable).toBe(false);
  });

  it("handles a network failure and never puts the key in the message", async () => {
    const fetchFn = (async () => {
      throw new Error("down re_secretkey");
    }) as typeof fetch;
    const error = await failure(
      createResendAdmin({ apiKey: "re_secretkey", fetch: fetchFn }).checkKey(),
    );
    expect(error.retryable).toBe(true);
    expect(error.message).not.toContain("re_secretkey");
  });
});

describe("lists", () => {
  it("reads domains and ignores odd fields", async () => {
    const { calls, fetchFn } = fakeFetch(() =>
      json({ data: [{ id: "d1", name: "example.com", status: "verified", extra: 1 }, null] }),
    );
    const domains = await createResendAdmin({ apiKey: "re_k", fetch: fetchFn }).listDomains();
    expect(calls[0]?.url).toBe("https://api.resend.com/domains?limit=100");
    expect(domains[0]).toEqual({ id: "d1", name: "example.com", status: "verified" });
  });

  it("reads segments", async () => {
    const { calls, fetchFn } = fakeFetch(() =>
      json({ data: [{ id: "s1", name: "All subscribers" }] }),
    );
    const segments = await createResendAdmin({ apiKey: "re_k", fetch: fetchFn }).listSegments();
    expect(calls[0]?.url).toBe("https://api.resend.com/segments?limit=100");
    expect(segments).toEqual([{ id: "s1", name: "All subscribers" }]);
  });

  it("returns an empty list when the answer has no data", async () => {
    const { fetchFn } = fakeFetch(() => json({}));
    expect(await createResendAdmin({ apiKey: "re_k", fetch: fetchFn }).listSegments()).toEqual([]);
  });

  it("reads the records of one domain", async () => {
    const { calls, fetchFn } = fakeFetch(() =>
      json({
        records: [
          {
            record: "DKIM",
            type: "TXT",
            name: "resend._domainkey",
            value: "p=abc",
            status: "verified",
          },
        ],
      }),
    );
    const records = await createResendAdmin({ apiKey: "re_k", fetch: fetchFn }).getDomainRecords(
      "d1",
    );
    expect(calls[0]?.url).toBe("https://api.resend.com/domains/d1");
    expect(records[0]).toEqual({
      purpose: "DKIM",
      type: "TXT",
      name: "resend._domainkey",
      value: "p=abc",
      status: "verified",
    });
  });

  it("refuses a domain ID that could change the path", async () => {
    const { calls, fetchFn } = fakeFetch(() => json({}));
    const error = await failure(
      createResendAdmin({ apiKey: "re_k", fetch: fetchFn }).getDomainRecords("../api-keys"),
    );
    expect(error.code).toBe("invalid_input");
    expect(calls).toHaveLength(0);
  });
});
