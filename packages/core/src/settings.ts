import { type Db, eq, settings } from "@altpress/db";
import { activityInsert } from "./activity";
import { contentVersionBump } from "./content-version";
import { CoreError } from "./errors";
import { type Actor, assertAllowed } from "./permissions";

const KEY_PATTERN = /^[a-z][a-z0-9]*(\.[a-z][a-z0-9]*)*$/;
const MAX_KEY_LENGTH = 100;

export async function getSetting(db: Db, actor: Actor, key: string): Promise<unknown> {
  assertAllowed(actor, "settings.manage");
  const [row] = await db.select().from(settings).where(eq(settings.key, key));
  return row ? (JSON.parse(row.value) as unknown) : null;
}

/** For server code that acts for the site itself, such as sending mail. Never call it for a request. */
export async function readSettingForServer(db: Db, key: string): Promise<unknown> {
  const [row] = await db.select().from(settings).where(eq(settings.key, key));
  return row ? (JSON.parse(row.value) as unknown) : null;
}

/** Saves one setting and its activity entry together. The entry names the key, never the value. */
export async function setSetting(db: Db, actor: Actor, key: string, value: unknown): Promise<void> {
  assertAllowed(actor, "settings.manage");
  if (key.length > MAX_KEY_LENGTH || !KEY_PATTERN.test(key)) {
    throw new CoreError(
      "invalid_input",
      "A setting name uses lowercase letters and numbers, with dots between parts, for example site.name.",
      "key",
    );
  }
  const json: string | undefined = JSON.stringify(value);
  if (typeof json !== "string") {
    throw new CoreError(
      "invalid_input",
      "This value cannot be saved. Send text, a number, true or false, a list or an object.",
      "value",
    );
  }

  await db.batch([
    db
      .insert(settings)
      .values({ key, value: json })
      .onConflictDoUpdate({ target: settings.key, set: { value: json, updatedAt: new Date() } }),
    activityInsert(db, actor, {
      action: "settings.updated",
      targetType: "setting",
      targetId: key,
    }),
    // A setting may change what readers see (the site's name, its design), so cached pages go stale.
    contentVersionBump(db),
  ]);
}
