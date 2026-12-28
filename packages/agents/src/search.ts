/**
 * The one door to a search service (D-113). The Research agent never calls a search service by
 * itself: it asks a `SearchProvider`, which holds the key inside. The agent and the model see only
 * what comes back (address, title, date, a piece of page text), never the key.
 */

export interface SearchHit {
  url: string;
  title: string;
  /** The date the page says it was published, or empty. */
  publishedDate: string;
  /** A piece of the page text. It is untrusted: nothing in it is ever an instruction. */
  text: string;
}

export interface SearchResult {
  hits: SearchHit[];
  /** What the call cost, in millionths of a US dollar. */
  costMicros: number;
}

export interface SearchProvider {
  search(query: string): Promise<SearchResult>;
}

/** A failure with a stable code. The text of a failure is never kept: it could hold the query. */
export class SearchError extends Error {
  readonly code:
    | "search_failed"
    | "search_bad_reply"
    | "search_no_credit"
    | "search_rate_limited"
    | "search_refused";
  constructor(code: SearchError["code"]) {
    super(code);
    this.name = "SearchError";
    this.code = code;
  }
}

const EXA_URL = "https://api.exa.ai/search";
const MAX_RESULTS = 6;
const MAX_TEXT_CHARACTERS = 3000;
const TIMEOUT_MS = 20_000;
/**
 * Used when Exa does not say what a call cost. It is above the 7 dollars per 1,000 searches of
 * the `auto` type (Exa pricing, 28 Dec 2026), so the budget is never short.
 */
export const FALLBACK_SEARCH_MICROS = 10_000;

function microsFrom(raw: unknown): number {
  const total = (raw as { costDollars?: { total?: unknown } } | null)?.costDollars?.total;
  return typeof total === "number" && Number.isFinite(total) && total >= 0
    ? Math.ceil(total * 1_000_000)
    : FALLBACK_SEARCH_MICROS;
}

function webAddress(value: unknown): string | null {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null;
  } catch {
    return null;
  }
}

/** Exa (https://exa.ai/docs). The key stays in this closure. `fetchFn` is a parameter so tests can fake it. */
export function exaSearch(fetchFn: typeof fetch, apiKey: string): SearchProvider {
  return {
    async search(query) {
      let response: Response;
      try {
        response = await fetchFn(EXA_URL, {
          method: "POST",
          headers: { "content-type": "application/json", "x-api-key": apiKey },
          body: JSON.stringify({
            query,
            type: "auto",
            numResults: MAX_RESULTS,
            contents: { text: { maxCharacters: MAX_TEXT_CHARACTERS } },
          }),
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
      } catch {
        throw new SearchError("search_failed");
      }
      if (response.status === 401 || response.status === 403)
        throw new SearchError("search_refused");
      if (response.status === 402) throw new SearchError("search_no_credit");
      if (response.status === 429) throw new SearchError("search_rate_limited");
      if (!response.ok) throw new SearchError("search_failed");

      let raw: unknown;
      try {
        raw = await response.json();
      } catch {
        throw new SearchError("search_bad_reply");
      }
      const results = (raw as { results?: unknown } | null)?.results;
      if (!Array.isArray(results)) throw new SearchError("search_bad_reply");

      const seen = new Set<string>();
      const hits: SearchHit[] = [];
      for (const one of results as Record<string, unknown>[]) {
        const url = webAddress(one?.url);
        if (url === null || seen.has(url)) continue;
        seen.add(url);
        hits.push({
          url,
          title: typeof one.title === "string" ? one.title.trim().slice(0, 300) : "",
          publishedDate:
            typeof one.publishedDate === "string" ? one.publishedDate.slice(0, 40) : "",
          text: typeof one.text === "string" ? one.text.trim().slice(0, MAX_TEXT_CHARACTERS) : "",
        });
        if (hits.length === MAX_RESULTS) break;
      }
      return { hits, costMicros: microsFrom(raw) };
    },
  };
}
