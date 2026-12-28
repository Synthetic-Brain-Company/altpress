import { afterEach, describe, expect, it, vi } from "vitest";
import {
  canAsk,
  cleanQuestion,
  factSources,
  nextAttempt,
  packDate,
  QUESTION_MAX,
  researchApi,
  safeHref,
  sourceHost,
  sourceName,
} from "./research";

afterEach(() => vi.unstubAllGlobals());

function fake(answer: unknown, status = 200) {
  const calls: { url: string; init: RequestInit }[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return new Response(status === 204 ? null : JSON.stringify(answer), {
      status,
      headers: { "content-type": "application/json" },
    });
  });
  return calls;
}

const pack = {
  id: "rpk_one",
  question: "Q?",
  summary: "S",
  facts: [],
  unconfirmed: [],
  sources: [],
  createdAt: "2026-12-15T12:00:00.000Z",
};

describe("the research calls", () => {
  it("asks with POST, the question as JSON and the Idempotency-Key header", async () => {
    const calls = fake({ pack }, 201);
    expect(await researchApi.ask("What is the fee?", "key-1")).toEqual(pack);
    expect(calls[0]?.url).toBe("/api/v1/research");
    expect(calls[0]?.init.method).toBe("POST");
    expect(JSON.parse(String(calls[0]?.init.body))).toEqual({ question: "What is the fee?" });
    const headers = calls[0]?.init.headers as Record<string, string>;
    expect(headers["idempotency-key"]).toBe("key-1");
    expect(headers["content-type"]).toBe("application/json");
  });

  it("lists with an encoded cursor, and reads one pack", async () => {
    const calls = fake({ items: [], nextCursor: null });
    await researchApi.list();
    await researchApi.list("a b/c");
    expect(calls[0]?.url).toBe("/api/v1/research");
    expect(calls[1]?.url).toBe("/api/v1/research?cursor=a%20b%2Fc");
    const one = fake({ pack });
    expect(await researchApi.get("rpk_one")).toEqual(pack);
    expect(one[0]?.url).toBe("/api/v1/research/rpk_one");
  });

  it("reads, saves and removes the Exa key under /api/v1/agents/search-key", async () => {
    const calls = fake({ saved: true, lastFour: "1234" });
    await researchApi.keyStatus();
    await researchApi.saveKey("made-up-exa-key-1234");
    expect(calls[0]?.url).toBe("/api/v1/agents/search-key");
    expect(calls[1]?.url).toBe("/api/v1/agents/search-key");
    expect(calls[1]?.init.method).toBe("PUT");
    expect(JSON.parse(String(calls[1]?.init.body))).toEqual({ apiKey: "made-up-exa-key-1234" });
    const gone = fake(null, 204);
    await researchApi.removeKey();
    expect(gone[0]?.init.method).toBe("DELETE");
  });

  it("shows the server's words when it refuses", async () => {
    fake(
      { error: { code: "agent_paused", message: "The Research agent is paused.", field: null } },
      409,
    );
    await expect(researchApi.ask("What is the fee?", "k")).rejects.toMatchObject({
      code: "agent_paused",
      message: "The Research agent is paused.",
    });
  });
});

describe("the question", () => {
  it("is cleaned the way the server does", () => {
    expect(cleanQuestion("  What   is\n the fee? ")).toBe("What is the fee?");
  });

  it("needs 3 to 500 characters after cleaning", () => {
    expect(canAsk("abc")).toBe(true);
    expect(canAsk("ab")).toBe(false);
    expect(canAsk("  a   ")).toBe(false);
    // "a   b" is 3 characters once the spaces are made into one.
    expect(canAsk("  a   b  ")).toBe(true);
    expect(canAsk("")).toBe(false);
    expect(canAsk("x".repeat(QUESTION_MAX))).toBe(true);
    expect(canAsk("x".repeat(QUESTION_MAX + 1))).toBe(false);
    // Extra spaces do not count.
    expect(canAsk(`${"x ".repeat(249)}x`)).toBe(true);
  });
});

describe("nextAttempt", () => {
  const make = () => "new-key";
  it("makes a key for a first question", () => {
    expect(nextAttempt(null, " What  is it? ", make)).toEqual({
      question: "What is it?",
      key: "new-key",
    });
  });

  it("keeps the key for the same question, also with other spacing, so a retry is safe", () => {
    const first = { question: "What is it?", key: "first-key" };
    expect(nextAttempt(first, "What   is it?", make)).toBe(first);
  });

  it("makes a new key when the question changes", () => {
    const first = { question: "What is it?", key: "first-key" };
    expect(nextAttempt(first, "What is that?", make)).toEqual({
      question: "What is that?",
      key: "new-key",
    });
  });
});

describe("links and names", () => {
  it("allows only web addresses in a link", () => {
    expect(safeHref("https://example.com/a")).toBe("https://example.com/a");
    expect(safeHref("http://example.com/")).toBe("http://example.com/");
    for (const bad of [
      "javascript:alert(1)",
      "data:text/html,x",
      "file:///etc/passwd",
      "nope",
      "",
    ]) {
      expect(safeHref(bad), bad).toBe("");
    }
  });

  it("names the site of an address without www", () => {
    expect(sourceHost("https://www.example.com/a/b")).toBe("example.com");
    expect(sourceHost("https://news.example.org/")).toBe("news.example.org");
    expect(sourceHost("not an address")).toBe("");
  });

  it("names a source by its title, else its site, else its number", () => {
    const base = { n: 2, url: "https://www.example.com/a", title: "", publishedDate: "" };
    expect(sourceName({ ...base, title: "  A title " })).toBe("A title");
    expect(sourceName(base)).toBe("example.com");
    expect(sourceName({ ...base, url: "bad" })).toBe("Source 2");
  });

  it("finds the sources of a fact in order and leaves out a number with no source", () => {
    const sources = [1, 2, 3].map((n) => ({
      n,
      url: `https://example.com/${n}`,
      title: `T${n}`,
      publishedDate: "",
    }));
    expect(factSources({ text: "x", sources: [3, 9, 1] }, sources).map((s) => s.n)).toEqual([3, 1]);
    expect(factSources({ text: "x", sources: [] }, sources)).toEqual([]);
  });
});

describe("packDate", () => {
  it("writes a date for a reader", () => {
    expect(packDate("2026-12-15T12:00:00.000Z")).toBe("15 Dec 2026");
  });

  it("gives nothing for a value that is not a date", () => {
    expect(packDate("")).toBe("");
    expect(packDate("yesterday")).toBe("");
  });
});
