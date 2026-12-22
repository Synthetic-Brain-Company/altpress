import { afterEach, describe, expect, it, vi } from "vitest";
import { issuesApi, TEST_SENT_NOTE } from "./issues";

afterEach(() => vi.unstubAllGlobals());

describe("issuesApi.test", () => {
  it("posts only the post ID, never an address", async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
      calls.push({ url, init });
      return new Response(JSON.stringify({ sent: true }), { status: 200 });
    });
    expect(await issuesApi.test("pst_1")).toEqual({ sent: true });
    expect(calls[0]?.url).toBe("/api/v1/issues/test");
    expect(calls[0]?.init.method).toBe("POST");
    expect(JSON.parse(String(calls[0]?.init.body))).toEqual({ postId: "pst_1" });
  });

  it("passes on the words of a refusal", async () => {
    vi.stubGlobal(
      "fetch",
      async () =>
        new Response(
          JSON.stringify({
            error: { code: "email_failed", message: "Email is not set up yet.", field: null },
          }),
          { status: 502 },
        ),
    );
    await expect(issuesApi.test("pst_1")).rejects.toMatchObject({
      code: "email_failed",
      message: "Email is not set up yet.",
    });
  });

  it("has a note that says where the test went", () => {
    expect(TEST_SENT_NOTE).toContain("your own address");
  });
});
