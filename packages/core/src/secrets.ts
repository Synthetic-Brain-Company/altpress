import {
  decryptSecret,
  type EncryptedValue,
  encryptSecret,
  type KeyRing,
  lastFour,
} from "@altpress/crypto";
import { type Db, eq, secrets } from "@altpress/db";
import { generateId } from "@altpress/ids";
import { activityInsert } from "./activity";
import { CoreError } from "./errors";
import { type Actor, assertAllowed } from "./permissions";

const NAME_PATTERN = /^[a-z][a-zA-Z0-9]*(\.[a-z][a-zA-Z0-9]*)*$/;
const MAX_NAME_LENGTH = 100;
const MAX_VALUE_LENGTH = 2000;

function contextFor(rowId: string) {
  return { table: "secrets", column: "ciphertext", rowId };
}

function checkName(name: string): void {
  if (name.length > MAX_NAME_LENGTH || !NAME_PATTERN.test(name)) {
    throw new CoreError(
      "invalid_input",
      "A secret name uses letters and numbers, with dots between parts, for example resend.apiKey.",
      "name",
    );
  }
}

/**
 * Saves one secret, encrypted. The activity entry names the secret and never holds the value.
 * Only the owner may do this.
 */
export async function saveSecret(
  db: Db,
  ring: KeyRing,
  actor: Actor,
  name: string,
  value: string,
  options: { showLastFour?: boolean } = {},
): Promise<void> {
  assertAllowed(actor, "settings.manage");
  checkName(name);
  if (value.length === 0 || value.length > MAX_VALUE_LENGTH) {
    throw new CoreError("invalid_input", "This value is empty or too long.", "value");
  }

  const [existing] = await db
    .select({ id: secrets.id })
    .from(secrets)
    .where(eq(secrets.name, name));
  const id = existing?.id ?? generateId("sec");
  const encrypted = await encryptSecret(ring, contextFor(id), value);
  const row = {
    keyVersion: encrypted.keyVersion,
    iv: encrypted.iv,
    ciphertext: encrypted.ciphertext,
    lastFour: options.showLastFour === false ? "" : lastFour(value),
  };
  const entry = activityInsert(db, actor, {
    action: "secret.saved",
    targetType: "secret",
    targetId: name,
  });

  await db.batch([
    existing
      ? db
          .update(secrets)
          .set({ ...row, updatedAt: new Date() })
          .where(eq(secrets.name, name))
      : db.insert(secrets).values({ id, name, ...row }),
    entry,
  ]);
}

/** Owner only. Removes a saved secret for good. The activity entry names it and never holds the value. */
export async function deleteSecret(db: Db, actor: Actor, name: string): Promise<void> {
  assertAllowed(actor, "settings.manage");
  checkName(name);
  await db.batch([
    db.delete(secrets).where(eq(secrets.name, name)),
    activityInsert(db, actor, { action: "secret.removed", targetType: "secret", targetId: name }),
  ]);
}

/** Says whether a secret is saved and shows its last 4 characters. Never returns the value. */
export async function getSecretStatus(
  db: Db,
  actor: Actor,
  name: string,
): Promise<{ saved: false } | { saved: true; lastFour: string }> {
  assertAllowed(actor, "settings.manage");
  checkName(name);
  const [row] = await db
    .select({ lastFour: secrets.lastFour })
    .from(secrets)
    .where(eq(secrets.name, name));
  return row ? { saved: true, lastFour: row.lastFour } : { saved: false };
}

/**
 * Decrypts a secret at the moment it is used, for example to call Resend.
 * Server code only. The value must never go to a model, a log or an API answer.
 * Returns null when nothing is saved.
 */
export async function useSecret(db: Db, ring: KeyRing, name: string): Promise<string | null> {
  checkName(name);
  const [row] = await db.select().from(secrets).where(eq(secrets.name, name));
  if (!row) return null;
  const value: EncryptedValue = {
    keyVersion: row.keyVersion,
    iv: row.iv,
    ciphertext: row.ciphertext,
  };
  return decryptSecret(ring, contextFor(row.id), value);
}
