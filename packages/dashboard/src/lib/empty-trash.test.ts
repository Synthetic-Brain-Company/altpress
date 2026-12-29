import { afterEach, describe, expect, it, vi } from "vitest";
import { newsletterWritingApi } from "./newsletter-writing";
import { researchApi } from "./research";
import { ApiProblem } from "./settings-api";

afterEach(() => vi.unstubAllGlobals());

function fake(status: number, body: unknown) {
  const calls: { url: string; init: RequestInit }[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return new Response(JSON.stringify(body), {
      status,
      headers: { "content-type": "application/json" },
    });
  });
  return calls;
}

describe("emptyTrash", () => {
  it("posts an empty JSON body to the packs route and gives back the answer", async () => {
    const calls = fake(200, { removed: 3, more: false });
    expect(await researchApi.emptyTrash()).toEqual({ removed: 3, more: false });
    expect(calls[0]?.url).toBe("/api/v1/research/trash/empty");
    expect(calls[0]?.init.method).toBe("POST");
    expect(calls[0]?.init.body).toBe("{}");
  });

  it("posts an empty JSON body to the letters route and gives back the answer", async () => {
    const calls = fake(200, { removed: 100, more: true });
    expect(await newsletterWritingApi.emptyTrash()).toEqual({ removed: 100, more: true });
    expect(calls[0]?.url).toBe("/api/v1/newsletter-drafts/trash/empty");
    expect(calls[0]?.init.method).toBe("POST");
    expect(calls[0]?.init.body).toBe("{}");
  });

  it("throws the server's problem with its code", async () => {
    fake(403, { error: { code: "not_allowed", message: "Only a person can empty the trash." } });
    const problem = await researchApi.emptyTrash().catch((error) => error);
    expect(problem).toBeInstanceOf(ApiProblem);
    expect(problem).toMatchObject({ code: "not_allowed" });
  });
});
