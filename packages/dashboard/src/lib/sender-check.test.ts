import { afterEach, describe, expect, it, vi } from "vitest";
import { issuesApi } from "./issues";

afterEach(() => vi.unstubAllGlobals());

describe("issuesApi.senderCheck", () => {
  it("reads the check from the issues address", async () => {
    const calls: string[] = [];
    const answer = { state: "ok", domain: "news.example.test", message: "Fine." };
    vi.stubGlobal("fetch", async (url: string) => {
      calls.push(url);
      return new Response(JSON.stringify(answer), { status: 200 });
    });
    expect(await issuesApi.senderCheck()).toEqual(answer);
    expect(calls).toEqual(["/api/v1/issues/sender-check"]);
  });

  it("passes on the words of a refusal", async () => {
    vi.stubGlobal(
      "fetch",
      async () =>
        new Response(
          JSON.stringify({
            error: { code: "email_failed", message: "Resend could not answer.", field: null },
          }),
          { status: 502 },
        ),
    );
    await expect(issuesApi.senderCheck()).rejects.toMatchObject({
      code: "email_failed",
      message: "Resend could not answer.",
    });
  });
});
