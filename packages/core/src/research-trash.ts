import { and, type Db, desc, eq, isNotNull, lte, researchPacks, sql } from "@altpress/db";
import { activityInsert } from "./activity";
import { decodeCursor, encodeCursor } from "./cursor";
import { CoreError } from "./errors";
import { type Actor, assertAllowed } from "./permissions";
import { EMPTY_TRASH_LIMIT, purgeTime, TRASH_DAYS } from "./trash";

// The trash for research packs (D-122). It is for a person's own delete, so it is apart from the
// code that the Research and Newsletter writing agents use.

const DEFAULT_PAGE_SIZE = 20;
const MAX_PAGE_SIZE = 50;
const DAY_MS = 86_400_000;

export interface TrashedPack {
  id: string;
  question: string;
  summary: string;
  createdAt: Date;
  deletedAt: Date;
  /** The day the clock removes it for good. */
  purgeAt: Date;
}

/** Packs in the trash, the most recently deleted first, a page at a time. Person only. */
export async function listResearchTrash(
  db: Db,
  actor: Actor,
  options: { limit?: number; cursor?: string } = {},
): Promise<{ items: TrashedPack[]; nextCursor: string | null }> {
  assertAllowed(actor, "agents.run");
  if (actor.type !== "user") throw new CoreError("not_allowed", "Only a person can see the trash.");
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
      deletedAt: researchPacks.deletedAt,
    })
    .from(researchPacks)
    .where(
      and(
        isNotNull(researchPacks.deletedAt),
        after
          ? sql`(${researchPacks.deletedAt} < ${after.at} or (${researchPacks.deletedAt} = ${after.at} and ${researchPacks.id} < ${after.id}))`
          : undefined,
      ),
    )
    .orderBy(desc(researchPacks.deletedAt), desc(researchPacks.id))
    .limit(limit + 1);
  const page = rows.slice(0, limit);
  const items: TrashedPack[] = [];
  for (const row of page) {
    if (row.deletedAt === null) continue;
    items.push({ ...row, deletedAt: row.deletedAt, purgeAt: purgeTime(row.deletedAt) });
  }
  const last = items[items.length - 1];
  return {
    items,
    nextCursor: rows.length > limit && last ? encodeCursor(last.deletedAt, last.id) : null,
  };
}

/**
 * Takes a pack out of the trash. It is back in the list at once, with its first date. A pack that
 * is not in the trash gives `not_found`, so a second restore is safe. Person only.
 */
export async function restoreResearchPack(db: Db, actor: Actor, id: string): Promise<void> {
  assertAllowed(actor, "agents.run");
  if (actor.type !== "user") {
    throw new CoreError("not_allowed", "Only a person can restore a pack.");
  }
  const [row] = await db
    .select({ id: researchPacks.id })
    .from(researchPacks)
    .where(and(eq(researchPacks.id, id), isNotNull(researchPacks.deletedAt)))
    .limit(1);
  if (!row) throw new CoreError("not_found", "This research pack is not in the trash.");
  await db.batch([
    db
      .update(researchPacks)
      .set({ deletedAt: null })
      .where(and(eq(researchPacks.id, id), isNotNull(researchPacks.deletedAt))),
    activityInsert(db, actor, {
      action: "research.pack_restored",
      targetType: "agent",
      targetId: "research",
      details: { packId: id },
    }),
  ]);
}

/**
 * Removes packs that have been in the trash for 30 days. A person deleted each one and the
 * dashboard said it would go, so this runs as the system, like the clock that purges posts. Safe
 * to run twice: a pack that is gone is not found again, and one restored a moment ago is kept.
 * Returns how many it removed.
 */
export async function purgeResearchTrash(db: Db, now: Date = new Date()): Promise<number> {
  const old = await db
    .select({ id: researchPacks.id })
    .from(researchPacks)
    .where(
      and(
        isNotNull(researchPacks.deletedAt),
        lte(researchPacks.deletedAt, new Date(now.getTime() - TRASH_DAYS * DAY_MS)),
      ),
    )
    .orderBy(researchPacks.deletedAt)
    .limit(50);
  let removed = 0;
  for (const row of old) {
    // `deleted_at is not null` again: a pack restored a moment ago must never be removed.
    const [gone] = await db.batch([
      db
        .delete(researchPacks)
        .where(and(eq(researchPacks.id, row.id), sql`${researchPacks.deletedAt} is not null`))
        .returning({ id: researchPacks.id }),
    ]);
    if (gone.length === 0) continue;
    await activityInsert(
      db,
      { type: "system" },
      {
        action: "research.pack_purged",
        targetType: "agent",
        targetId: "research",
        details: { packId: row.id },
      },
    );
    removed += 1;
  }
  return removed;
}

const EMPTY_STEP = 50;

/**
 * Removes every pack in the trash now, instead of waiting for the 30 days (D-129). This cannot be
 * undone, so only a person can do it: the dashboard asks first, and that is the approval. A key and
 * an agent are turned away. Each pack removed is written to the activity log with the person's
 * name. A pack restored a moment ago is kept. Safe to run twice. Returns how many it removed and
 * whether more are left (the call stops at `EMPTY_TRASH_LIMIT`).
 */
export async function emptyResearchTrash(
  db: Db,
  actor: Actor,
): Promise<{ removed: number; more: boolean }> {
  assertAllowed(actor, "agents.run");
  if (actor.type !== "user") {
    throw new CoreError("not_allowed", "Only a person can empty the trash.");
  }
  let removed = 0;
  while (removed < EMPTY_TRASH_LIMIT) {
    const batch = await db
      .select({ id: researchPacks.id })
      .from(researchPacks)
      .where(isNotNull(researchPacks.deletedAt))
      .orderBy(researchPacks.deletedAt)
      .limit(Math.min(EMPTY_STEP, EMPTY_TRASH_LIMIT - removed));
    if (batch.length === 0) return { removed, more: false };
    for (const row of batch) {
      const [gone] = await db.batch([
        db
          .delete(researchPacks)
          .where(and(eq(researchPacks.id, row.id), sql`${researchPacks.deletedAt} is not null`))
          .returning({ id: researchPacks.id }),
      ]);
      if (gone.length === 0) continue;
      await activityInsert(db, actor, {
        action: "research.pack_emptied",
        targetType: "agent",
        targetId: "research",
        details: { packId: row.id },
      });
      removed += 1;
    }
  }
  const [left] = await db
    .select({ id: researchPacks.id })
    .from(researchPacks)
    .where(isNotNull(researchPacks.deletedAt))
    .limit(1);
  return { removed, more: left !== undefined };
}

/**
 * Deletes one pack in the trash for good, now (D-132). This cannot be undone, so only a person can
 * do it: the dashboard asks first, and that is the approval. A pack that is not in the trash
 * (gone, restored, or never deleted) gives `not_found`, so a second press is safe and a live pack
 * can never be removed here. The removal is written to the activity log with the person's name.
 */
export async function deleteResearchPackForGood(db: Db, actor: Actor, id: string): Promise<void> {
  assertAllowed(actor, "agents.run");
  if (actor.type !== "user") {
    throw new CoreError("not_allowed", "Only a person can delete a pack for good.");
  }
  const [gone] = await db.batch([
    db
      .delete(researchPacks)
      .where(and(eq(researchPacks.id, id), sql`${researchPacks.deletedAt} is not null`))
      .returning({ id: researchPacks.id }),
  ]);
  if (gone.length === 0)
    throw new CoreError("not_found", "This research pack is not in the trash.");
  await activityInsert(db, actor, {
    action: "research.pack_removed",
    targetType: "agent",
    targetId: "research",
    details: { packId: id },
  });
}
