import { afterEach, describe, expect, it, vi } from "vitest";
import { researchApi } from "./research";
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

describe("researchApi.trash", () => {
  it("reads the trash, with a cursor made safe for an address", async () => {
    const calls = fake(200, { items: [], nextCursor: null });
    await researchApi.trash();
    await researchApi.trash("a b&c");
    expect(calls[0]?.url).toBe("/api/v1/research/trash");
    expect(calls[1]?.url).toBe("/api/v1/research/trash?cursor=a%20b%26c");
  });
});

describe("researchApi.restore", () => {
  it("sends a POST with an empty JSON body, with the ID made safe for an address", async () => {
    const calls = fake(200, { restored: true });
    await researchApi.restore("rpk_one/../x");
    expect(calls[0]?.url).toBe("/api/v1/research/rpk_one%2F..%2Fx/restore");
    expect(calls[0]?.init.method).toBe("POST");
    expect(calls[0]?.init.body).toBe("{}");
  });

  it("throws the server's problem with its code", async () => {
    fake(404, { error: { code: "not_found", message: "Not in the trash." } });
    const problem = await researchApi.restore("rpk_gone").catch((error) => error);
    expect(problem).toBeInstanceOf(ApiProblem);
    expect(problem).toMatchObject({ code: "not_found" });
  });
});
