import { and, type Db, desc, eq, isNull, issues, newsletterDrafts, posts, sql } from "@altpress/db";
import { activityInsert } from "./activity";
import { decodeCursor, encodeCursor } from "./cursor";
import { CoreError } from "./errors";
import { type Actor, assertAllowed } from "./permissions";
import { createDraft, type PostSummary } from "./posts";

const DEFAULT_PAGE_SIZE = 20;
const MAX_PAGE_SIZE = 50;
const MAX_KEY_LENGTH = 200;
const MAX_NOTE_LENGTH = 500;
// biome-ignore lint/suspicious/noControlCharactersInRegex: this is the check for them.
const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f]/;

export interface NewsletterDraft {
  id: string;
  /** The draft post the agent made. */
  postId: string;
  /** The post's title now (the writer may have changed it). Empty when the post is gone. */
  title: string;
  runId: string;
  note: string;
  /** The 5 subject lines it suggests. A post has no field for them, so the writer copies one. */
  subjects: string[];
  /** The 3 preview texts it suggests. */
  previews: string[];
  /** The posts it read. */
  sourcePostIds: string[];
  /** The research pack it also read, or empty. The pack may have been deleted since. */
  researchPackId: string;
  createdAt: Date;
}

export interface NewNewsletterDraft {
  runId: string;
  title: string;
  subtitle: string;
  /** Tiptap JSON of the letter. */
  content: unknown;
  note: string;
  subjects: string[];
  previews: string[];
  sourcePostIds: string[];
  /** The research pack that was read too, if any. */
  researchPackId?: string;
  idempotencyKey?: string;
}

function readList(json: string): string[] {
  try {
    const value: unknown = JSON.parse(json);
    return Array.isArray(value)
      ? value.filter((item): item is string => typeof item === "string")
      : [];
  } catch {
    return [];
  }
}

function draftOf(row: typeof newsletterDrafts.$inferSelect, title: string): NewsletterDraft {
  return {
    id: row.id,
    postId: row.postId,
    title,
    runId: row.runId,
    note: row.note,
    subjects: readList(row.subjectsJson),
    previews: readList(row.previewsJson),
    sourcePostIds: readList(row.sourcePostIdsJson),
    researchPackId: row.researchPackId,
    createdAt: row.createdAt,
  };
}

function checkedKey(key: string | undefined): string | null {
  if (key === undefined) return null;
  if (key.length === 0 || key.length > MAX_KEY_LENGTH || CONTROL_CHARACTERS.test(key)) {
    throw new CoreError("invalid_input", "The Idempotency-Key is not valid.", "idempotencyKey");
  }
  return key;
}

/** The note as it is kept: trimmed, one line, at most 500 characters. Empty is fine. */
export function checkedNote(note: string | undefined): string {
  const text = (note ?? "").trim().replace(/\s+/g, " ");
  if (text.length > MAX_NOTE_LENGTH || CONTROL_CHARACTERS.test(text)) {
    throw new CoreError(
      "invalid_input",
      `The note can be at most ${MAX_NOTE_LENGTH} characters.`,
      "note",
    );
  }
  return text;
}

/** The draft this person made with this Idempotency-Key, or null. */
export async function findNewsletterDraftByKey(
  db: Db,
  actor: Actor,
  key: string | undefined,
): Promise<NewsletterDraft | null> {
  assertAllowed(actor, "agents.run");
  const checked = checkedKey(key);
  if (checked === null || actor.type !== "user") return null;
  const [row] = await db
    .select({ draft: newsletterDrafts, title: posts.title })
    .from(newsletterDrafts)
    .innerJoin(posts, and(eq(posts.id, newsletterDrafts.postId), isNull(posts.deletedAt)))
    .where(
      and(eq(newsletterDrafts.createdById, actor.id), eq(newsletterDrafts.idempotencyKey, checked)),
    )
    .limit(1);
  return row ? draftOf(row.draft, row.title) : null;
}

/**
 * Saves the agent's letter as a draft post (marked "Agent draft") and keeps its suggested lines.
 * Nothing here publishes or sends: a new post is always a draft with delivery "none".
 */
export async function saveNewsletterDraft(
  db: Db,
  actor: Actor,
  input: NewNewsletterDraft,
): Promise<{ draft: NewsletterDraft; post: PostSummary }> {
  assertAllowed(actor, "agents.run");
  if (actor.type !== "user")
    throw new CoreError("not_allowed", "Only a person can start an agent.");
  const key = checkedKey(input.idempotencyKey);
  const { post } = await createDraft(db, actor, {
    title: input.title,
    subtitle: input.subtitle,
    content: input.content,
    madeByAgent: "newsletter",
  });
  const [saved] = await db.batch([
    db
      .insert(newsletterDrafts)
      .values({
        postId: post.id,
        runId: input.runId,
        note: checkedNote(input.note),
        subjectsJson: JSON.stringify(input.subjects),
        previewsJson: JSON.stringify(input.previews),
        sourcePostIdsJson: JSON.stringify(input.sourcePostIds),
        researchPackId: input.researchPackId ?? "",
        createdById: actor.id,
        idempotencyKey: key,
      })
      .returning(),
    activityInsert(db, actor, {
      action: "newsletter.draft_saved",
      targetType: "post",
      targetId: post.id,
      details: {
        runId: input.runId,
        posts: input.sourcePostIds.length,
        research: (input.researchPackId ?? "") !== "",
      },
    }),
  ]);
  const row = saved[0];
  if (!row) throw new CoreError("conflict", "The newsletter draft could not be saved.");
  return { draft: draftOf(row, post.title), post };
}

/**
 * One draft. A draft that is not there gives `not_found`. So does a draft whose post is in the
 * trash: it comes back when the post is restored (D-123).
 */
export async function getNewsletterDraft(
  db: Db,
  actor: Actor,
  id: string,
): Promise<NewsletterDraft> {
  assertAllowed(actor, "agents.run");
  const [row] = await db
    .select({ draft: newsletterDrafts, title: posts.title })
    .from(newsletterDrafts)
    .innerJoin(posts, and(eq(posts.id, newsletterDrafts.postId), isNull(posts.deletedAt)))
    .where(eq(newsletterDrafts.id, id))
    .limit(1);
  if (!row) throw new CoreError("not_found", "This newsletter draft does not exist.");
  return draftOf(row.draft, row.title);
}

/** Drafts, newest first, a page at a time. A draft whose post is in the trash is not listed. */
export async function listNewsletterDrafts(
  db: Db,
  actor: Actor,
  options: { limit?: number; cursor?: string } = {},
): Promise<{ items: NewsletterDraft[]; nextCursor: string | null }> {
  assertAllowed(actor, "agents.run");
  const limit = Math.min(
    Math.max(Math.trunc(options.limit ?? DEFAULT_PAGE_SIZE), 1),
    MAX_PAGE_SIZE,
  );
  const after = options.cursor ? decodeCursor(options.cursor) : null;
  const rows = await db
    .select({ draft: newsletterDrafts, title: posts.title })
    .from(newsletterDrafts)
    .innerJoin(posts, and(eq(posts.id, newsletterDrafts.postId), isNull(posts.deletedAt)))
    .where(
      after
        ? sql`(${newsletterDrafts.createdAt} < ${after.at} or (${newsletterDrafts.createdAt} = ${after.at} and ${newsletterDrafts.id} < ${after.id}))`
        : undefined,
    )
    .orderBy(desc(newsletterDrafts.createdAt), desc(newsletterDrafts.id))
    .limit(limit + 1);
  const items = rows.slice(0, limit);
  const last = items[items.length - 1];
  return {
    items: items.map((row) => draftOf(row.draft, row.title)),
    nextCursor:
      rows.length > limit && last ? encodeCursor(last.draft.createdAt, last.draft.id) : null,
  };
}

/**
 * The last letters that were sent, newest first, as Tiptap JSON. The agent reads them to copy the
 * writer's tone. A letter that was never sent is not here.
 */
export async function recentSentLetters(
  db: Db,
  actor: Actor,
  limit: number,
): Promise<{ id: string; title: string; content: unknown }[]> {
  assertAllowed(actor, "posts.read");
  const rows = await db
    .select({ id: posts.id, title: posts.title, content: posts.content })
    .from(issues)
    .innerJoin(posts, eq(issues.postId, posts.id))
    .where(and(eq(issues.status, "sent"), isNull(posts.deletedAt)))
    .orderBy(desc(issues.sentAt))
    .limit(Math.min(Math.max(Math.trunc(limit), 0), 5));
  return rows.map((row) => {
    let content: unknown = null;
    try {
      content = JSON.parse(row.content);
    } catch {
      content = null;
    }
    return { id: row.id, title: row.title, content };
  });
}
