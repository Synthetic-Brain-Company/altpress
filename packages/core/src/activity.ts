import { activityEntries, type Db, desc, sql } from "@altpress/db";
import { CoreError } from "./errors";
import { type Actor, assertAllowed } from "./permissions";

const DEFAULT_PAGE_SIZE = 50;
const MAX_PAGE_SIZE = 100;

export interface ActivityInput {
  /** A stable dotted name such as "post.created". */
  action: string;
  targetType?: string;
  targetId?: string;
  /** Never an email, link, token, key or IP address. */
  details?: Record<string, unknown>;
}

/**
 * Builds the insert without running it, so a caller can save it in one batch with the change it describes.
 * Await it, or pass it to `db.batch`.
 */
export function activityInsert(db: Db, actor: Actor, input: ActivityInput) {
  return db.insert(activityEntries).values({
    actorType: actor.type,
    actorId: actor.type === "system" ? null : actor.id,
    action: input.action,
    targetType: input.targetType ?? null,
    targetId: input.targetId ?? null,
    details: JSON.stringify(input.details ?? {}),
  });
}

export async function recordActivity(db: Db, actor: Actor, input: ActivityInput): Promise<void> {
  await activityInsert(db, actor, input);
}

// A cursor is the time and ID of the last entry on the page. It is only ever made and read here.
function encodeCursor(at: Date, id: string): string {
  return btoa(`${at.getTime()}:${id}`).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function decodeCursor(cursor: string): { at: number; id: string } {
  try {
    const text = atob(cursor.replace(/-/g, "+").replace(/_/g, "/"));
    const match = /^(\d{1,15}):([0-9A-Za-z_]+)$/.exec(text);
    if (match) return { at: Number(match[1]), id: match[2] as string };
  } catch {
    // Falls through to the refusal below.
  }
  throw new CoreError(
    "invalid_input",
    "This page link is not valid. Start from the first page.",
    "cursor",
  );
}

export async function listActivity(
  db: Db,
  actor: Actor,
  options: { cursor?: string; limit?: number },
) {
  assertAllowed(actor, "activity.read");
  const limit = Math.min(
    Math.max(Math.trunc(options.limit ?? DEFAULT_PAGE_SIZE), 1),
    MAX_PAGE_SIZE,
  );

  const query = db.select().from(activityEntries);
  const after = options.cursor ? decodeCursor(options.cursor) : null;
  const rows = await (after
    ? query.where(
        sql`(${activityEntries.at} < ${after.at} or (${activityEntries.at} = ${after.at} and ${activityEntries.id} < ${after.id}))`,
      )
    : query
  )
    .orderBy(desc(activityEntries.at), desc(activityEntries.id))
    .limit(limit + 1);

  const items = rows.slice(0, limit);
  const last = items[items.length - 1];
  return {
    items,
    nextCursor: rows.length > limit && last ? encodeCursor(last.at, last.id) : null,
  };
}
