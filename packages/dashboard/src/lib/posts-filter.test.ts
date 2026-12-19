import { afterEach, describe, expect, it, vi } from "vitest";
import { postsApi } from "./posts";

afterEach(() => vi.unstubAllGlobals());

function fake() {
  const urls: string[] = [];
  vi.stubGlobal("fetch", async (url: string) => {
    urls.push(url);
    return new Response(JSON.stringify({ data: [], nextCursor: null, counts: {} }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  });
  return urls;
}

describe("the Posts list filters", () => {
  it("sends the category address, with the tag and the status", async () => {
    const urls = fake();
    await postsApi.list({ tab: "draft", search: "", cursor: null, tag: "rent", category: "money" });
    const query = new URL(urls[0] ?? "", "http://x").searchParams;
    expect(query.get("category")).toBe("money");
    expect(query.get("tag")).toBe("rent");
    expect(query.get("status")).toBe("draft");
  });

  it("sends no category when none is picked", async () => {
    const urls = fake();
    await postsApi.list({ tab: "all", search: "", cursor: null, category: "" });
    await postsApi.list({ tab: "all", search: "", cursor: null });
    for (const url of urls)
      expect(new URL(url, "http://x").searchParams.has("category")).toBe(false);
  });
});
