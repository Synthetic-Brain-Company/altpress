import { call } from "./settings-api";

export interface ResearchSource {
  n: number;
  url: string;
  title: string;
  publishedDate: string;
}

export interface ResearchFact {
  text: string;
  sources: number[];
}

export interface ResearchPack {
  id: string;
  question: string;
  summary: string;
  facts: ResearchFact[];
  unconfirmed: string[];
  sources: ResearchSource[];
  createdAt: string;
}

export interface PackListItem {
  id: string;
  question: string;
  summary: string;
  createdAt: string;
}

export interface PackPage {
  items: PackListItem[];
  nextCursor: string | null;
}

export type SearchKeyStatus = { saved: boolean; lastFour: string };

const RESEARCH = "/api/v1/research";
const AGENTS = "/api/v1/agents";

export const researchApi = {
  /** Asks a question. The same `idempotencyKey` again gives back the first pack and costs nothing. */
  ask: async (question: string, idempotencyKey: string) =>
    (
      await call<{ pack: ResearchPack }>(
        "",
        {
          method: "POST",
          body: JSON.stringify({ question }),
          headers: { "idempotency-key": idempotencyKey },
        },
        RESEARCH,
      )
    ).pack,
  list: (cursor?: string) =>
    call<PackPage>(cursor ? `?cursor=${encodeURIComponent(cursor)}` : "", {}, RESEARCH),
  get: async (id: string) =>
    (await call<{ pack: ResearchPack }>(`/${encodeURIComponent(id)}`, {}, RESEARCH)).pack,
  keyStatus: () => call<SearchKeyStatus>("/search-key", {}, AGENTS),
  saveKey: (apiKey: string) =>
    call<SearchKeyStatus>(
      "/search-key",
      { method: "PUT", body: JSON.stringify({ apiKey }) },
      AGENTS,
    ),
  removeKey: () => call<undefined>("/search-key", { method: "DELETE" }, AGENTS),
};

export const QUESTION_MIN = 3;
export const QUESTION_MAX = 500;

/** The question as the server reads it: trimmed, with runs of spaces made into one. */
export function cleanQuestion(text: string): string {
  return text.trim().replace(/\s+/g, " ");
}

/** True when the question is long enough and not too long. */
export function canAsk(text: string): boolean {
  const length = cleanQuestion(text).length;
  return length >= QUESTION_MIN && length <= QUESTION_MAX;
}

/**
 * The key that makes a retry safe. The same question gets the same key until a run works, so a
 * second click after a lost connection gives back the first pack and costs nothing. A changed
 * question gets a new key.
 */
export function nextAttempt(
  previous: { question: string; key: string } | null,
  question: string,
  makeKey: () => string,
): { question: string; key: string } {
  const clean = cleanQuestion(question);
  return previous && previous.question === clean ? previous : { question: clean, key: makeKey() };
}

/** An address that is safe to put in a link: only http and https. Anything else gives "". */
export function safeHref(url: string): string {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" || parsed.protocol === "http:" ? parsed.toString() : "";
  } catch {
    return "";
  }
}

/** The site name of an address, for example "example.com". Empty when it is not an address. */
export function sourceHost(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

/** The name a source goes by: its title, or else its site. */
export function sourceName(source: ResearchSource): string {
  return source.title.trim() || sourceHost(source.url) || `Source ${source.n}`;
}

/** The sources a fact points at, in order. A number with no source is left out. */
export function factSources(fact: ResearchFact, sources: ResearchSource[]): ResearchSource[] {
  return fact.sources
    .map((n) => sources.find((source) => source.n === n))
    .filter((source): source is ResearchSource => source !== undefined);
}

/** A date as the writer reads it, for example "15 Dec 2026". Empty when it is not a date. */
export function packDate(iso: string): string {
  const time = new Date(iso);
  return Number.isNaN(time.getTime())
    ? ""
    : time.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}
