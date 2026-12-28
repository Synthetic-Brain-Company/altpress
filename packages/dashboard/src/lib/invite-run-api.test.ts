import { afterEach, describe, expect, it, vi } from "vitest";
import { invitesApi } from "./confirm-invites";

afterEach(() => vi.unstubAllGlobals());

function answer(data: unknown) {
  const seen: { url: string; method: string | undefined }[] = [];
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    seen.push({ url: String(url), method: init?.method });
    return new Response(JSON.stringify({ data }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  });
  return seen;
}

describe("invitesApi", () => {
  it("reads the status from the invites address", async () => {
    const status = {
      waiting: 3,
      live: 1,
      run: { state: "idle", startedAt: null, last: null },
    };
    const seen = answer(status);
    expect(await invitesApi.status()).toEqual(status);
    expect(seen).toEqual([{ url: "/api/v1/invites", method: undefined }]);
  });

  it("starts the run with a POST to /run", async () => {
    const seen = answer({ started: true, waiting: 3, running: true });
    expect(await invitesApi.start()).toEqual({ started: true, waiting: 3, running: true });
    expect(seen).toEqual([{ url: "/api/v1/invites/run", method: "POST" }]);
  });
});
