import { afterEach, describe, expect, it, vi } from "vitest";
import { newsletterWritingApi } from "./newsletter-writing";
import { ApiProblem } from "./settings-api";

afterEach(() => vi.unstubAllGlobals());

function fake(status: number, body: unknown = null) {
  const calls: { url: string; init: RequestInit }[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return new Response(body === null ? null : JSON.stringify(body), {
      status,
      headers: { "content-type": "application/json" },
    });
  });
  return calls;
}

describe("newsletterWritingApi.remove", () => {
  it("sends DELETE for that letter, with the ID made safe for an address", async () => {
    const calls = fake(204);
    await newsletterWritingApi.remove("ndr_one/../x");
    expect(calls[0]?.url).toBe("/api/v1/newsletter-drafts/ndr_one%2F..%2Fx");
    expect(calls[0]?.init.method).toBe("DELETE");
  });

  it("throws the server's problem with its code, also for a letter that was sent", async () => {
    fake(404, { error: { code: "not_found", message: "Gone." } });
    await expect(newsletterWritingApi.remove("ndr_gone")).rejects.toMatchObject({
      code: "not_found",
    });
    fake(409, { error: { code: "conflict", message: "This letter is live." } });
    const problem = await newsletterWritingApi.remove("ndr_live").catch((error) => error);
    expect(problem).toBeInstanceOf(ApiProblem);
    expect(problem).toMatchObject({ code: "conflict", message: "This letter is live." });
  });
});
