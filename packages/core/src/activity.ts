import {
  activityEntries,
  agentKeys,
  and,
  type Db,
  desc,
  eq,
  gte,
  inArray,
  like,
  sql,
  user,
} from "@altpress/db";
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

const WHO_VALUES = ["user", "agent_key", "system"] as const;
const RANGE_DAYS = [1, 7, 30, 365] as const;
// A kind is the first word of an action name, for example "post" in "post.draft_created".
const KIND_PATTERN = /^[a-z][a-z0-9]{0,29}$/;

export interface ActivityFilter {
  /** Only entries by this kind of actor. */
  who?: string;
  /** Only actions that start with this word, such as "post" or "key". */
  kind?: string;
  /** Only entries from the last 1, 7, 30 or 365 days. */
  days?: number;
}

/** One page of the log, newest first. `actorName` is the person's or key's name when we still have it. */
export async function listActivity(
  db: Db,
  actor: Actor,
  options: { cursor?: string; limit?: number } & ActivityFilter,
) {
  assertAllowed(actor, "activity.read");
  const limit = Math.min(
    Math.max(Math.trunc(options.limit ?? DEFAULT_PAGE_SIZE), 1),
    MAX_PAGE_SIZE,
  );

  if (options.who !== undefined && !WHO_VALUES.some((value) => value === options.who)) {
    throw new CoreError("invalid_input", "Choose a person, a key or AltPress.", "who");
  }
  if (options.kind !== undefined && !KIND_PATTERN.test(options.kind)) {
    throw new CoreError("invalid_input", "This kind is not valid.", "kind");
  }
  if (options.days !== undefined && !RANGE_DAYS.some((value) => value === options.days)) {
    throw new CoreError("invalid_input", "Choose 1, 7, 30 or 365 days.", "days");
  }

  const after = options.cursor ? decodeCursor(options.cursor) : null;
  const where = and(
    options.who
      ? eq(activityEntries.actorType, options.who as (typeof WHO_VALUES)[number])
      : undefined,
    options.kind ? like(activityEntries.action, `${options.kind}.%`) : undefined,
    options.days
      ? gte(activityEntries.at, new Date(Date.now() - options.days * 86_400_000))
      : undefined,
    after
      ? sql`(${activityEntries.at} < ${after.at} or (${activityEntries.at} = ${after.at} and ${activityEntries.id} < ${after.id}))`
      : undefined,
  );
  const rows = await db
    .select()
    .from(activityEntries)
    .where(where)
    .orderBy(desc(activityEntries.at), desc(activityEntries.id))
    .limit(limit + 1);

  const page = rows.slice(0, limit);
  const names = await actorNames(db, page);
  const items = page.map((row) => ({ ...row, actorName: names.get(row.actorId ?? "") ?? null }));
  const last = items[items.length - 1];
  return {
    items,
    nextCursor: rows.length > limit && last ? encodeCursor(last.at, last.id) : null,
  };
}

/** The names of the people and keys on one page. Two small queries at most. */
export async function actorNames(db: Db, rows: { actorType: string; actorId: string | null }[]) {
  const ids = (type: string) => [
    ...new Set(
      rows
        .filter((row) => row.actorType === type && row.actorId)
        .map((row) => row.actorId as string),
    ),
  ];
  const names = new Map<string, string>();
  const userIds = ids("user");
  const keyIds = ids("agent_key");
  if (userIds.length > 0) {
    for (const row of await db
      .select({ id: user.id, name: user.name })
      .from(user)
      .where(inArray(user.id, userIds))) {
      names.set(row.id, row.name);
    }
  }
  if (keyIds.length > 0) {
    for (const row of await db
      .select({ id: agentKeys.id, name: agentKeys.name })
      .from(agentKeys)
      .where(inArray(agentKeys.id, keyIds))) {
      names.set(row.id, row.name);
    }
  }
  return names;
}
