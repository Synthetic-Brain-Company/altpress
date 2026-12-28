import { afterEach, describe, expect, it, vi } from "vitest";
import { invitesApi } from "./confirm-invites";

afterEach(() => vi.unstubAllGlobals());

function answer(data: unknown) {
  const seen: { url: string; body: unknown }[] = [];
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    seen.push({ url: String(url), body: init?.body });
    return new Response(JSON.stringify({ data }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  });
  return seen;
}

describe("invitesApi.start", () => {
  it("asks for the first email unless told otherwise", async () => {
    const seen = answer({ started: true, waiting: 3, running: true });
    await invitesApi.start();
    expect(seen).toEqual([{ url: "/api/v1/invites/run", body: '{"kind":"invite"}' }]);
  });

  it("asks for the one reminder", async () => {
    const seen = answer({ started: true, waiting: 2, running: true });
    expect(await invitesApi.start("reminder")).toEqual({
      started: true,
      waiting: 2,
      running: true,
    });
    expect(seen).toEqual([{ url: "/api/v1/invites/run", body: '{"kind":"reminder"}' }]);
  });
});
