import { decryptSecret, encryptSecret, type KeyRing } from "@altpress/crypto";
import { asc, type Db, eq, sql, TOPIC_DEFAULTS, type TopicDefault, topics } from "@altpress/db";
import { generateId } from "@altpress/ids";
import { activityInsert } from "./activity";
import { CoreError } from "./errors";
import { type Actor, assertAllowed, decide } from "./permissions";

/** Resend allows 50 characters in a name and 200 in a description. */
export const TOPIC_NAME_MAX = 50;
export const TOPIC_DESCRIPTION_MAX = 200;
/** A site rarely needs more. The cap also keeps the list on one page. */
export const TOPIC_LIMIT = 20;

// biome-ignore lint/suspicious/noControlCharactersInRegex: this is the check for them.
const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f]/;

export interface TopicItem {
  id: string;
  name: string;
  description: string;
  defaultSubscription: TopicDefault;
  createdAt: Date;
}

export interface TopicInput {
  name: unknown;
  description?: unknown;
  defaultSubscription: unknown;
}

export interface CleanTopic {
  name: string;
  description: string;
  defaultSubscription: TopicDefault;
}

function context(rowId: string) {
  return { table: "topics", column: "resend", rowId };
}

function invalid(message: string, field: string): CoreError {
  return new CoreError("invalid_input", message, field);
}

function item(row: typeof topics.$inferSelect): TopicItem {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    defaultSubscription: row.defaultSubscription,
    createdAt: row.createdAt,
  };
}

/** Checks the words a person typed. Nothing is saved or sent. */
export function cleanTopic(input: TopicInput): CleanTopic {
  if (typeof input.name !== "string") throw invalid("The name must be text.", "name");
  const name = input.name.trim().replace(/\s+/g, " ");
  if (name.length === 0) throw invalid("Give the topic a name.", "name");
  if (name.length > TOPIC_NAME_MAX || CONTROL_CHARACTERS.test(name)) {
    throw invalid(`The name can be at most ${TOPIC_NAME_MAX} characters, on one line.`, "name");
  }
  const rawDescription = input.description ?? "";
  if (typeof rawDescription !== "string") {
    throw invalid("The description must be text.", "description");
  }
  const description = rawDescription.trim();
  if (description.length > TOPIC_DESCRIPTION_MAX || CONTROL_CHARACTERS.test(description)) {
    throw invalid(
      `The description can be at most ${TOPIC_DESCRIPTION_MAX} characters, on one line.`,
      "description",
    );
  }
  const choice = TOPIC_DEFAULTS.find((value) => value === input.defaultSubscription);
  if (!choice) {
    throw invalid(
      "Choose who gets this topic: every reader (opt_in) or only readers who ask (opt_out).",
      "defaultSubscription",
    );
  }
  return { name, description, defaultSubscription: choice };
}

function canReadTopics(actor: Actor): boolean {
  return (
    actor.type !== "system" &&
    (decide(actor, "subscribers.read") !== "deny" || decide(actor, "issues.send") !== "deny")
  );
}

/** The topics, oldest first. Whoever may read subscribers or ask for a send may read this list. */
export async function listTopics(db: Db, actor: Actor): Promise<TopicItem[]> {
  if (!canReadTopics(actor)) {
    throw new CoreError("not_allowed", "You do not have permission to do this.");
  }
  const rows = await db
    .select()
    .from(topics)
    .orderBy(asc(topics.createdAt), asc(topics.id))
    .limit(TOPIC_LIMIT);
  return rows.map(item);
}

/**
 * The checks before a topic is made in Resend: who may do it, the words, the cap and a name that is
 * not taken. Only the owner may. It changes nothing, so the caller can ask Resend next. Resend
 * cannot take a topic back out of this flow, so nothing is asked of it until all of this holds.
 */
export async function assertCanAddTopic(
  db: Db,
  actor: Actor,
  input: TopicInput,
): Promise<CleanTopic> {
  assertAllowed(actor, "settings.manage");
  const clean = cleanTopic(input);
  const [counted] = await db.select({ total: sql<number>`count(*)` }).from(topics);
  if (Number(counted?.total ?? 0) >= TOPIC_LIMIT) {
    throw new CoreError("conflict", `A site can have at most ${TOPIC_LIMIT} topics.`);
  }
  const [taken] = await db
    .select({ id: topics.id })
    .from(topics)
    .where(eq(topics.nameKey, clean.name.toLowerCase()))
    .limit(1);
  if (taken) throw new CoreError("conflict", "A topic with this name already exists.", "name");
  return clean;
}

/** Keeps the topic after Resend made it. The Resend topic ID is stored encrypted. */
export async function saveTopic(
  db: Db,
  ring: KeyRing,
  actor: Actor,
  clean: CleanTopic,
  resendTopicId: string,
): Promise<TopicItem> {
  assertAllowed(actor, "settings.manage");
  if (actor.type === "system") throw new CoreError("not_allowed", "Not allowed.");
  const id = generateId("top");
  const encrypted = await encryptSecret(ring, context(id), resendTopicId);
  try {
    await db.batch([
      db.insert(topics).values({
        id,
        name: clean.name,
        nameKey: clean.name.toLowerCase(),
        description: clean.description,
        defaultSubscription: clean.defaultSubscription,
        resendKeyVersion: encrypted.keyVersion,
        resendIv: encrypted.iv,
        resendCiphertext: encrypted.ciphertext,
        createdById: actor.id,
      }),
      // The log names the topic. It never holds the Resend ID.
      activityInsert(db, actor, {
        action: "topic.created",
        targetType: "topic",
        targetId: id,
        details: { name: clean.name, defaultSubscription: clean.defaultSubscription },
      }),
    ]);
  } catch (error) {
    // Two people adding the same name at once: the unique name key lets only one win.
    if (String(error).includes("UNIQUE") || String((error as Error)?.cause).includes("UNIQUE")) {
      throw new CoreError("conflict", "A topic with this name already exists.", "name");
    }
    throw error;
  }
  const [row] = await db.select().from(topics).where(eq(topics.id, id)).limit(1);
  if (!row) throw new CoreError("conflict", "The topic could not be saved.");
  return item(row);
}

/** The Resend topic ID, or null when the topic is gone. Server code only: never log or return it. */
export async function readTopicResendId(
  db: Db,
  ring: KeyRing,
  topicId: string,
): Promise<string | null> {
  const [row] = await db.select().from(topics).where(eq(topics.id, topicId)).limit(1);
  if (!row) return null;
  return decryptSecret(ring, context(row.id), {
    keyVersion: row.resendKeyVersion,
    iv: row.resendIv,
    ciphertext: row.resendCiphertext,
  });
}

/**
 * Which topic an issue goes to. A named topic must exist. When none is named and the site has one
 * topic, that one is used, so a script written before topics existed keeps working. With none or
 * several, a person must choose: without a topic Resend would ignore what readers asked for.
 */
export async function resolveTopicId(db: Db, requested?: unknown): Promise<string> {
  if (requested !== undefined && requested !== null) {
    if (typeof requested !== "string" || requested.length === 0 || requested.length > 64) {
      throw invalid("The topic ID is not valid.", "topicId");
    }
    const [row] = await db
      .select({ id: topics.id })
      .from(topics)
      .where(eq(topics.id, requested))
      .limit(1);
    if (!row) throw invalid("No topic has this ID.", "topicId");
    return row.id;
  }
  const rows = await db.select({ id: topics.id }).from(topics).limit(2);
  const [first, second] = rows;
  if (!first) {
    throw new CoreError(
      "conflict",
      "Add a topic in Settings, Email sending, first. Every email goes to one topic.",
    );
  }
  if (second) throw invalid("Choose a topic for this email.", "topicId");
  return first.id;
}
