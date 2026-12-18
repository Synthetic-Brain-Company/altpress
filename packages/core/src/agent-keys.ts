import { lastFour } from "@altpress/crypto";
import { agentKeys, and, type Db, desc, eq, isNull } from "@altpress/db";
import { generateId } from "@altpress/ids";
import { activityInsert } from "./activity";
import { CoreError } from "./errors";
import { type Actor, assertAllowed, type Scope } from "./permissions";

/** Every scope a key can hold (docs/API.md > Scopes). None lets a key publish, send or delete. */
export const AGENT_SCOPES = [
  "posts:read",
  "drafts:write",
  "media:write",
  "publish:request",
  "send:request",
  "subscribers:count",
  "subscribers:read",
  "stats:read",
  "approvals:read",
] as const satisfies readonly Scope[];

const SECRET_PREFIX = "ap_";
const SECRET_RANDOM_LENGTH = 40;
const MAX_SECRET_LENGTH = 100;
const ALPHABET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
const MAX_NAME_LENGTH = 60;
const MAX_KEYS_LISTED = 100;
// A key used more than once a minute does not write to the database each time.
const LAST_USED_GAP_MS = 60_000;
// biome-ignore lint/suspicious/noControlCharactersInRegex: this is the check for them.
const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f]/;

/** What the dashboard and the API may show about a key. The secret is not here. */
export interface AgentKeyRecord {
  id: string;
  name: string;
  /** The last 4 characters of the secret. */
  lastFour: string;
  scopes: Scope[];
  expiresAt: Date | null;
  lastUsedAt: Date | null;
  createdAt: Date;
}

export interface NewAgentKey {
  name: string;
  scopes: string[];
  expiresAt?: Date | null;
}

/** A random secret like `ap_` + 40 letters and digits. Picks without bias. */
function makeSecret(): string {
  const limit = 256 - (256 % ALPHABET.length);
  let random = "";
  while (random.length < SECRET_RANDOM_LENGTH) {
    for (const byte of crypto.getRandomValues(new Uint8Array(SECRET_RANDOM_LENGTH))) {
      if (byte < limit && random.length < SECRET_RANDOM_LENGTH) {
        random += ALPHABET[byte % ALPHABET.length];
      }
    }
  }
  return SECRET_PREFIX + random;
}

async function hashSecret(secret: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(secret));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function parseScopes(json: string): Scope[] {
  try {
    const parsed: unknown = JSON.parse(json);
    if (!Array.isArray(parsed)) return [];
    return AGENT_SCOPES.filter((scope) => parsed.includes(scope));
  } catch {
    return [];
  }
}

function toRecord(row: typeof agentKeys.$inferSelect): AgentKeyRecord {
  return {
    id: row.id,
    name: row.name,
    lastFour: row.lastFour,
    scopes: parseScopes(row.scopes),
    expiresAt: row.expiresAt,
    lastUsedAt: row.lastUsedAt,
    createdAt: row.createdAt,
  };
}

/**
 * Makes a key. Returns the secret once. It is not stored and cannot be shown again.
 * Only the owner may do this, and never a key.
 */
export async function createAgentKey(
  db: Db,
  actor: Actor,
  input: NewAgentKey,
  now: Date = new Date(),
): Promise<{ key: AgentKeyRecord; secret: string }> {
  assertAllowed(actor, "keys.manage");
  if (actor.type !== "user") throw new CoreError("not_allowed", "Only a person can make a key.");

  const name = input.name.trim();
  if (name.length === 0 || name.length > MAX_NAME_LENGTH || CONTROL_CHARACTERS.test(name)) {
    throw new CoreError(
      "invalid_input",
      `Give the key a name of 1 to ${MAX_NAME_LENGTH} characters.`,
      "name",
    );
  }
  const scopes = [...new Set(input.scopes)];
  if (
    scopes.length === 0 ||
    !scopes.every((scope) => AGENT_SCOPES.some((known) => known === scope))
  ) {
    throw new CoreError("invalid_input", "Choose at least one scope from the list.", "scopes");
  }
  const expiresAt = input.expiresAt ?? null;
  if (expiresAt !== null && expiresAt.getTime() <= now.getTime()) {
    throw new CoreError("invalid_input", "The end date must be in the future.", "expiresAt");
  }

  const secret = makeSecret();
  const id = generateId("key");
  const [inserted] = await db.batch([
    db
      .insert(agentKeys)
      .values({
        id,
        name,
        keyHash: await hashSecret(secret),
        lastFour: lastFour(secret),
        scopes: JSON.stringify(scopes),
        expiresAt,
        createdBy: actor.id,
        createdAt: now,
      })
      .returning(),
    activityInsert(db, actor, {
      action: "key.created",
      targetType: "agent_key",
      targetId: id,
      details: { name, scopes },
    }),
  ]);
  const row = inserted[0];
  if (!row) throw new Error("The key was not saved.");
  return { key: toRecord(row), secret };
}

/** The keys that are not revoked, newest first. */
export async function listAgentKeys(db: Db, actor: Actor): Promise<AgentKeyRecord[]> {
  assertAllowed(actor, "keys.manage");
  const rows = await db
    .select()
    .from(agentKeys)
    .where(isNull(agentKeys.revokedAt))
    .orderBy(desc(agentKeys.createdAt), desc(agentKeys.id))
    .limit(MAX_KEYS_LISTED);
  return rows.map(toRecord);
}

/** Stops a key at once. The row stays, so the activity log still points at it. */
export async function revokeAgentKey(
  db: Db,
  actor: Actor,
  id: string,
  now: Date = new Date(),
): Promise<void> {
  assertAllowed(actor, "keys.manage");
  const [existing] = await db
    .select({ name: agentKeys.name })
    .from(agentKeys)
    .where(and(eq(agentKeys.id, id), isNull(agentKeys.revokedAt)));
  if (!existing) throw new CoreError("not_found", "There is no such key.");
  await db.batch([
    db.update(agentKeys).set({ revokedAt: now }).where(eq(agentKeys.id, id)),
    activityInsert(db, actor, {
      action: "key.revoked",
      targetType: "agent_key",
      targetId: id,
      details: { name: existing.name },
    }),
  ]);
}

/**
 * Turns a secret from an `Authorization: Bearer ap_…` header into an actor with that key's scopes.
 * Returns null for a key that is unknown, revoked or past its end date. The answer is the same
 * for all of them, so a caller cannot tell which it was.
 */
export async function authenticateAgentKey(
  db: Db,
  secret: string,
  now: Date = new Date(),
): Promise<Actor | null> {
  if (!secret.startsWith(SECRET_PREFIX) || secret.length > MAX_SECRET_LENGTH) return null;
  const [row] = await db
    .select()
    .from(agentKeys)
    .where(eq(agentKeys.keyHash, await hashSecret(secret)));
  return actorForRow(db, row, now);
}

/**
 * The actor for a key we already know by its ID. A connected app (OAuth) holds the ID of the key
 * that was made for it when the owner approved. Revoking that key in the dashboard ends the
 * connection at once. Returns null for a key that is unknown, revoked or past its end date.
 */
export async function authenticateKeyId(
  db: Db,
  keyId: string,
  now: Date = new Date(),
): Promise<Actor | null> {
  const [row] = await db.select().from(agentKeys).where(eq(agentKeys.id, keyId));
  return actorForRow(db, row, now);
}

async function actorForRow(
  db: Db,
  row: typeof agentKeys.$inferSelect | undefined,
  now: Date,
): Promise<Actor | null> {
  if (!row || row.revokedAt !== null) return null;
  if (row.expiresAt !== null && row.expiresAt.getTime() <= now.getTime()) return null;

  if (row.lastUsedAt === null || now.getTime() - row.lastUsedAt.getTime() > LAST_USED_GAP_MS) {
    await db.update(agentKeys).set({ lastUsedAt: now }).where(eq(agentKeys.id, row.id));
  }
  return { type: "agent_key", id: row.id, scopes: parseScopes(row.scopes) };
}
