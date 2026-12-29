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

describe("researchApi.remove", () => {
  it("sends DELETE for that pack, with the ID made safe for an address", async () => {
    const calls = fake(204);
    await researchApi.remove("rpk_one/../x");
    expect(calls[0]?.url).toBe("/api/v1/research/rpk_one%2F..%2Fx");
    expect(calls[0]?.init.method).toBe("DELETE");
  });

  it("throws the server's problem, with its code", async () => {
    fake(404, { error: { code: "not_found", message: "This research pack does not exist." } });
    await expect(researchApi.remove("rpk_gone")).rejects.toMatchObject({
      code: "not_found",
    });
    fake(404, { error: { code: "not_found", message: "x" } });
    await expect(researchApi.remove("rpk_gone")).rejects.toBeInstanceOf(ApiProblem);
  });
});
