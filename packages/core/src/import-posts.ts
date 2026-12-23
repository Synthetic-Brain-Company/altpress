import type { Db } from "@altpress/db";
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

/**
 * Saves an imported post. It is always a draft: nothing here can publish or send, so what comes in
 * from outside waits for the writer, like anything else an agent or a script makes. The source key
 * is the `Idempotency-Key`, so a second run finds the first draft.
 */
export async function importDraft(
  db: Db,
  actor: Actor,
  input: NewDraft & { sourceKey: string },
): Promise<{ post: PostSummary; created: boolean }> {
  assertCanImport(actor);
  const { sourceKey, ...draft } = input;
  return createDraft(db, actor, { ...draft, idempotencyKey: sourceKey });
}
