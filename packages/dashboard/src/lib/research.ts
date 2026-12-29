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

/** A pack in the trash. It goes for good on `purgeAt`. */
export interface TrashItem extends PackListItem {
  deletedAt: string;
  purgeAt: string;
}

export interface TrashPage {
  items: TrashItem[];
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
  /** Moves a pack to the trash for 30 days. A pack that is already gone answers 404. */
  remove: (id: string) =>
    call<undefined>(`/${encodeURIComponent(id)}`, { method: "DELETE" }, RESEARCH),
  /** The packs in the trash, the most recently deleted first. */
  trash: (cursor?: string) =>
    call<TrashPage>(
      cursor ? `/trash?cursor=${encodeURIComponent(cursor)}` : "/trash",
      {},
      RESEARCH,
    ),
  /** Takes a pack out of the trash. A pack that is not in the trash answers 404. */
  restore: (id: string) =>
    call<{ restored: boolean }>(
      `/${encodeURIComponent(id)}/restore`,
      { method: "POST", body: JSON.stringify({}) },
      RESEARCH,
    ),
  /** Deletes one pack in the trash for good (D-132). A pack that is not in the trash answers 404. */
  purge: (id: string) =>
    call<{ removed: boolean }>(
      `/${encodeURIComponent(id)}/purge`,
      { method: "POST", body: JSON.stringify({}) },
      RESEARCH,
    ),
  /** Deletes every pack in the trash for good (D-129). At most 100 at a time: `more` says if some are left. */
  emptyTrash: () =>
    call<{ removed: number; more: boolean }>(
      "/trash/empty",
      { method: "POST", body: JSON.stringify({}) },
      RESEARCH,
    ),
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

type Node = Record<string, unknown>;

/** Text that the agent wrote. It carries the `agent` mark, which draws a teal bar in the editor (D-126). */
const AGENT = { type: "agent" };

function textNode(text: string, href = ""): Node | null {
  if (text === "") return null;
  return href === ""
    ? { type: "text", text, marks: [AGENT] }
    : { type: "text", text, marks: [{ type: "link", attrs: { href } }, AGENT] };
}

function paragraph(...parts: (Node | null)[]): Node {
  return { type: "paragraph", content: parts.filter((part): part is Node => part !== null) };
}

/**
 * The text blocks that put a pack into a post: one bullet for each confirmed fact, each ending in
 * numbered links to its sources, then a "Sources" heading and one line for each source. They are
 * plain blocks, so the writer edits them like any other text. Claims the agent could not confirm
 * are left out on purpose. The summary is left out too: it is the agent's own wording, not a
 * sourced fact. A pack with no fact gives nothing.
 */
export function packToNodes(pack: ResearchPack): Node[] {
  const facts = pack.facts.filter((fact) => fact.text.trim() !== "");
  if (facts.length === 0) return [];
  const used = new Set<number>();
  const bullets = facts.map((fact) => {
    const links = factSources(fact, pack.sources).flatMap((source) => {
      used.add(source.n);
      return [textNode(" "), textNode(`[${source.n}]`, safeHref(source.url))];
    });
    return { type: "listItem", content: [paragraph(textNode(fact.text.trim()), ...links)] };
  });
  const lines = pack.sources
    .filter((source) => used.has(source.n))
    .map((source) => {
      const host = sourceHost(source.url);
      const date = packDate(source.publishedDate);
      const note = [host, date].filter((part) => part !== "").join(", ");
      return paragraph(
        textNode(`[${source.n}] `),
        textNode(sourceName(source), safeHref(source.url)),
        textNode(note === "" ? "" : ` (${note})`),
      );
    });
  return [
    { type: "bulletList", content: bullets },
    {
      type: "heading",
      attrs: { level: 3 },
      content: [{ type: "text", text: "Sources", marks: [AGENT] }],
    },
    ...lines,
  ];
}
