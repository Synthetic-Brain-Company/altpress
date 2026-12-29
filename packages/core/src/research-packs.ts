import { and, type Db, desc, eq, isNull, researchPacks, sql } from "@altpress/db";
import { activityInsert } from "./activity";
import { decodeCursor, encodeCursor } from "./cursor";
import { CoreError } from "./errors";
import { type Actor, assertAllowed } from "./permissions";

const DEFAULT_PAGE_SIZE = 20;
const MAX_PAGE_SIZE = 50;
const MAX_KEY_LENGTH = 200;
// biome-ignore lint/suspicious/noControlCharactersInRegex: this is the check for them.
const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f]/;

export interface ResearchSource {
  /** The number a fact uses to point at this source, from 1. */
  n: number;
  url: string;
  title: string;
  /** The date the page says it was published, or empty. */
  publishedDate: string;
}

export interface ResearchFact {
  text: string;
  /** Numbers of sources (`ResearchSource.n`). Never empty: a fact with no source is not a fact. */
  sources: number[];
}

export interface ResearchPack {
  id: string;
  runId: string;
  question: string;
  summary: string;
  facts: ResearchFact[];
  /** Claims the agent could not back with a source. */
  unconfirmed: string[];
  sources: ResearchSource[];
  createdAt: Date;
}

export interface NewResearchPack {
  runId: string;
  question: string;
  summary: string;
  facts: ResearchFact[];
  unconfirmed: string[];
  sources: ResearchSource[];
  idempotencyKey?: string;
}

function readList<T>(json: string): T[] {
  try {
    const value: unknown = JSON.parse(json);
    return Array.isArray(value) ? (value as T[]) : [];
  } catch {
    return [];
  }
}

function pack(row: typeof researchPacks.$inferSelect): ResearchPack {
  return {
    id: row.id,
    runId: row.runId,
    question: row.question,
    summary: row.summary,
    facts: readList<ResearchFact>(row.factsJson),
    unconfirmed: readList<string>(row.unconfirmedJson),
    sources: readList<ResearchSource>(row.sourcesJson),
    createdAt: row.createdAt,
  };
}

/** The rule of D-113 in one place: a fact keeps only sources that exist, and has at least one. */
export function checkFacts(
  facts: ResearchFact[],
  sources: ResearchSource[],
): { facts: ResearchFact[]; unconfirmed: string[] } {
  const known = new Set(sources.map((source) => source.n));
  const kept: ResearchFact[] = [];
  const moved: string[] = [];
  for (const fact of facts) {
    const used = [...new Set(fact.sources)].filter((n) => known.has(n));
    if (used.length > 0) kept.push({ text: fact.text, sources: used });
    else moved.push(fact.text);
  }
  return { facts: kept, unconfirmed: moved };
}

/** An Idempotency-Key is 1 to 200 characters with no control characters. */
export function checkedKey(key: string | undefined): string | null {
  if (key === undefined) return null;
  if (key.length === 0 || key.length > MAX_KEY_LENGTH || CONTROL_CHARACTERS.test(key)) {
    throw new CoreError("invalid_input", "The Idempotency-Key is not valid.", "idempotencyKey");
  }
  return key;
}

/** The pack this person made with this Idempotency-Key, or null. */
export async function findPackByKey(
  db: Db,
  actor: Actor,
  key: string | undefined,
): Promise<ResearchPack | null> {
  assertAllowed(actor, "agents.run");
  const checked = checkedKey(key);
  if (checked === null || actor.type !== "user") return null;
  const [row] = await db
    .select()
    .from(researchPacks)
    .where(and(eq(researchPacks.createdById, actor.id), eq(researchPacks.idempotencyKey, checked)))
    .limit(1);
  return row ? pack(row) : null;
}

/**
 * Saves a pack. Every fact is checked against the sources first: a fact with no source that
 * exists moves to the claims that could not be confirmed. The pack holds no page text.
 */
export async function saveResearchPack(
  db: Db,
  actor: Actor,
  input: NewResearchPack,
): Promise<ResearchPack> {
  assertAllowed(actor, "agents.run");
  if (actor.type !== "user")
    throw new CoreError("not_allowed", "Only a person can start an agent.");
  const key = checkedKey(input.idempotencyKey);
  const checked = checkFacts(input.facts, input.sources);
  const [saved] = await db.batch([
    db
      .insert(researchPacks)
      .values({
        runId: input.runId,
        question: input.question,
        summary: input.summary,
        factsJson: JSON.stringify(checked.facts),
        unconfirmedJson: JSON.stringify([...input.unconfirmed, ...checked.unconfirmed]),
        sourcesJson: JSON.stringify(input.sources),
        createdById: actor.id,
        idempotencyKey: key,
      })
      .returning(),
    activityInsert(db, actor, {
      action: "research.pack_saved",
      targetType: "agent",
      targetId: "research",
      details: { runId: input.runId, facts: checked.facts.length, sources: input.sources.length },
    }),
  ]);
  const row = saved[0];
  if (!row) throw new CoreError("conflict", "The research pack could not be saved.");
  return pack(row);
}

/** One pack. A pack that is not there gives `not_found`. */
export async function getResearchPack(db: Db, actor: Actor, id: string): Promise<ResearchPack> {
  assertAllowed(actor, "agents.run");
  const [row] = await db
    .select()
    .from(researchPacks)
    .where(and(eq(researchPacks.id, id), isNull(researchPacks.deletedAt)))
    .limit(1);
  if (!row) throw new CoreError("not_found", "This research pack does not exist.");
  return pack(row);
}

/** Packs, newest first, a page at a time. The list holds the question and the summary only. */
export async function listResearchPacks(
  db: Db,
  actor: Actor,
  options: { limit?: number; cursor?: string } = {},
): Promise<{
  items: { id: string; question: string; summary: string; createdAt: Date }[];
  nextCursor: string | null;
}> {
  assertAllowed(actor, "agents.run");
  const limit = Math.min(
    Math.max(Math.trunc(options.limit ?? DEFAULT_PAGE_SIZE), 1),
    MAX_PAGE_SIZE,
  );
  const after = options.cursor ? decodeCursor(options.cursor) : null;
  const rows = await db
    .select({
      id: researchPacks.id,
      question: researchPacks.question,
      summary: researchPacks.summary,
      createdAt: researchPacks.createdAt,
    })
    .from(researchPacks)
    .where(
      and(
        isNull(researchPacks.deletedAt),
        after
          ? sql`(${researchPacks.createdAt} < ${after.at} or (${researchPacks.createdAt} = ${after.at} and ${researchPacks.id} < ${after.id}))`
          : undefined,
      ),
    )
    .orderBy(desc(researchPacks.createdAt), desc(researchPacks.id))
    .limit(limit + 1);
  const items = rows.slice(0, limit);
  const last = items[items.length - 1];
  return {
    items,
    nextCursor: rows.length > limit && last ? encodeCursor(last.createdAt, last.id) : null,
  };
}

/**
 * Moves a pack to the trash. It stays there for 30 days and can be restored, then the clock removes
 * it for good (D-122). Only a person can do it, never a key or an agent. Words the writer already
 * copied into a post stay there, because they are plain text. A pack that is not there, or is
 * already in the trash, gives `not_found`, so a second delete is safe. A pack in the trash is
 * hidden from the list, from `getResearchPack` and so from the Newsletter writing agent. The
 * activity log keeps the ID, not the question.
 */
export async function deleteResearchPack(db: Db, actor: Actor, id: string): Promise<void> {
  assertAllowed(actor, "agents.run");
  if (actor.type !== "user") throw new CoreError("not_allowed", "Only a person can delete a pack.");
  const [row] = await db
    .select({ id: researchPacks.id })
    .from(researchPacks)
    .where(and(eq(researchPacks.id, id), isNull(researchPacks.deletedAt)))
    .limit(1);
  if (!row) throw new CoreError("not_found", "This research pack does not exist.");
  await db.batch([
    db
      .update(researchPacks)
      .set({ deletedAt: new Date() })
      .where(and(eq(researchPacks.id, id), isNull(researchPacks.deletedAt))),
    activityInsert(db, actor, {
      action: "research.pack_deleted",
      targetType: "agent",
      targetId: "research",
      details: { packId: id },
    }),
  ]);
}
