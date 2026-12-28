import { describe, expect, it } from "vitest";
import { exaSearch, FALLBACK_SEARCH_MICROS, SearchError } from "./search";

const KEY = "made-up-search-key-for-tests";

function fakeFetch(reply: () => Response | Promise<Response>) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fn = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return reply();
  }) as unknown as typeof fetch;
  return { fn, calls };
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

describe("exaSearch", () => {
  it("asks Exa with the key in a header, never in the address or the body", async () => {
    const { fn, calls } = fakeFetch(() => json({ results: [] }));
    await exaSearch(fn, KEY).search("what is the UPI fee rule");
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe("https://api.exa.ai/search");
    expect(calls[0]?.init.method).toBe("POST");
    const headers = (calls[0]?.init.headers ?? {}) as Record<string, string>;
    expect(headers["x-api-key"]).toBe(KEY);
    expect(calls[0]?.url).not.toContain(KEY);
    const body = JSON.parse(String(calls[0]?.init.body));
    expect(body).toEqual({
      query: "what is the UPI fee rule",
      type: "auto",
      numResults: 6,
      contents: { text: { maxCharacters: 3000 } },
    });
    expect(String(calls[0]?.init.body)).not.toContain(KEY);
  });

  it("gives back address, title, date and text, and the cost Exa reports", async () => {
    const { fn } = fakeFetch(() =>
      json({
        results: [
          {
            url: "https://example.com/a",
            title: "  A title ",
            publishedDate: "2026-12-01T00:00:00.000Z",
            text: "  Page text. ",
          },
        ],
        costDollars: { total: 0.0071005 },
      }),
    );
    const result = await exaSearch(fn, KEY).search("q");
    expect(result.hits).toEqual([
      {
        url: "https://example.com/a",
        title: "A title",
        publishedDate: "2026-12-01T00:00:00.000Z",
        text: "Page text.",
      },
    ]);
    // 0.0071005 dollars is 7,100.5 millionths. It rounds up, so the budget is never short.
    expect(result.costMicros).toBe(7101);
  });

  it("uses a safe price when Exa does not say what it cost", async () => {
    for (const costDollars of [undefined, {}, { total: "0.007" }, { total: -1 }]) {
      const { fn } = fakeFetch(() => json({ results: [], costDollars }));
      expect((await exaSearch(fn, KEY).search("q")).costMicros).toBe(FALLBACK_SEARCH_MICROS);
    }
  });

  it("keeps only web addresses, once each, and at most 6", async () => {
    const results = [
      { url: "javascript:alert(1)", title: "x", text: "x" },
      { url: "file:///etc/passwd", title: "x", text: "x" },
      { url: "not a url", title: "x", text: "x" },
      { title: "no url", text: "x" },
      { url: "https://example.com/same", title: "one", text: "x" },
      { url: "https://example.com/same", title: "two", text: "x" },
      ...[1, 2, 3, 4, 5, 6, 7].map((n) => ({ url: `https://example.com/${n}`, text: "x" })),
    ];
    const { fn } = fakeFetch(() => json({ results }));
    const { hits } = await exaSearch(fn, KEY).search("q");
    expect(hits).toHaveLength(6);
    expect(hits.map((hit) => hit.url)).toEqual([
      "https://example.com/same",
      "https://example.com/1",
      "https://example.com/2",
      "https://example.com/3",
      "https://example.com/4",
      "https://example.com/5",
    ]);
    expect(hits[0]?.title).toBe("one");
  });

  it("cuts long text and a long title, and fills a missing field with nothing", async () => {
    const { fn } = fakeFetch(() =>
      json({
        results: [
          { url: "https://example.com/a", title: "t".repeat(900), text: "w".repeat(9000) },
          { url: "https://example.com/b" },
        ],
      }),
    );
    const { hits } = await exaSearch(fn, KEY).search("q");
    expect(hits[0]?.text).toHaveLength(3000);
    expect(hits[0]?.title).toHaveLength(300);
    expect(hits[1]).toEqual({
      url: "https://example.com/b",
      title: "",
      publishedDate: "",
      text: "",
    });
  });

  it("names each failure with a stable code", async () => {
    const cases: [number, string][] = [
      [401, "search_refused"],
      [403, "search_refused"],
      [402, "search_no_credit"],
      [429, "search_rate_limited"],
      [500, "search_failed"],
      [404, "search_failed"],
    ];
    for (const [status, code] of cases) {
      const { fn } = fakeFetch(() => json({ error: "nope" }, status));
      await expect(exaSearch(fn, KEY).search("q"), String(status)).rejects.toMatchObject({ code });
    }
  });

  it("refuses an answer it cannot read", async () => {
    for (const reply of [
      () => new Response("not json", { status: 200 }),
      () => json({}),
      () => json({ results: "no" }),
      () => json(null),
    ]) {
      const { fn } = fakeFetch(reply);
      await expect(exaSearch(fn, KEY).search("q")).rejects.toMatchObject({
        code: "search_bad_reply",
      });
    }
  });

  it("turns a network failure into a code, and keeps neither the key nor the query in it", async () => {
    const fn = (async () => {
      throw new Error(`could not reach api.exa.ai with ${KEY} for secret question`);
    }) as unknown as typeof fetch;
    const problem = await exaSearch(fn, KEY)
      .search("secret question")
      .catch((error: unknown) => error);
    expect(problem).toBeInstanceOf(SearchError);
    expect((problem as SearchError).code).toBe("search_failed");
    expect(String((problem as SearchError).message)).not.toContain(KEY);
    expect(String((problem as SearchError).message)).not.toContain("secret question");
  });
});
