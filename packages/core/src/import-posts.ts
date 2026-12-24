import { and, type Db, eq, isNull, posts, sql } from "@altpress/db";
import { type Actor, assertAllowed } from "./permissions";
import { createDraft, findDraftIdByKey, type NewDraft, type PostSummary } from "./posts";

/** Who may bring posts in from another site: the owner. */
export function assertCanImport(actor: Actor): void {
  assertAllowed(actor, "imports.create");
}

/** The draft an earlier import made for this source post, or null. A second import adds no copy. */
export async function findImportedDraft(
  db: Db,
  actor: Actor,
  sourceKey: string,
): Promise<string | null> {
  assertCanImport(actor);
  return findDraftIdByKey(db, actor, sourceKey);
}

/** The oldest date taken from an import. An export with a date before this has a wrong date. */
const OLDEST_IMPORTED_DATE = Date.UTC(1990, 0, 1);

/**
 * The date a post had on its old site, or null. A date that is not valid, is before 1990 or is in
 * the future is left out: the post then gets the day it is published, like any other post.
 */
export function importedDate(value: unknown, now: Date = new Date()): Date | null {
  const at = value instanceof Date ? value : typeof value === "string" ? new Date(value) : null;
  if (!at || Number.isNaN(at.getTime())) return null;
  return at.getTime() >= OLDEST_IMPORTED_DATE && at.getTime() <= now.getTime() ? at : null;
}

/**
 * Gives a draft the date it had on its old site, if it has none yet. This is for a post that an
 * earlier import made before dates were kept. A post that is already live is not changed, and a
 * date that is already there is not replaced. Returns true when the date was saved.
 */
export async function saveImportedDate(
  db: Db,
  actor: Actor,
  postId: string,
  value: unknown,
): Promise<boolean> {
  assertCanImport(actor);
  const at = importedDate(value);
  if (!at) return false;
  const changed = await db
    .update(posts)
    .set({ originalPublishedAt: at })
    .where(
      and(
        eq(posts.id, postId),
        isNull(posts.originalPublishedAt),
        sql`${posts.status} <> 'published'`,
        isNull(posts.deletedAt),
      ),
    )
    .returning({ id: posts.id });
  return changed.length > 0;
}

/**
 * Saves an imported post. It is always a draft: nothing here can publish or send, so what comes in
 * from outside waits for the writer, like anything else an agent or a script makes. The source key
 * is the `Idempotency-Key`, so a second run finds the first draft.
 */
export async function importDraft(
  db: Db,
  actor: Actor,
  input: Omit<NewDraft, "originalPublishedAt"> & {
    sourceKey: string;
    originalPublishedAt?: unknown;
  },
): Promise<{ post: PostSummary; created: boolean }> {
  assertCanImport(actor);
  const { sourceKey, originalPublishedAt, ...draft } = input;
  return createDraft(db, actor, {
    ...draft,
    originalPublishedAt: importedDate(originalPublishedAt),
    idempotencyKey: sourceKey,
  });
}
