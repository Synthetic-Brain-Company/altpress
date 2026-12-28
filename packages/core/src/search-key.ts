import type { KeyRing } from "@altpress/crypto";
import type { Db } from "@altpress/db";
import { CoreError } from "./errors";
import { type Actor, assertAllowed } from "./permissions";
import { deleteSecret, getSecretStatus, saveSecret, useSecret } from "./secrets";

/** The name of the saved Exa key. The key is stored encrypted, like every other key (D-113). */
export const SEARCH_KEY_SECRET = "exa.apiKey";
const KEY_FORMAT = /^[0-9A-Za-z_-]{8,200}$/;

/** What the screen shows. The key is never here, only its last 4 characters. */
export type SearchKeyStatus = { saved: false } | { saved: true; lastFour: string };

export function getSearchKeyStatus(db: Db, actor: Actor): Promise<SearchKeyStatus> {
  assertAllowed(actor, "settings.manage");
  return getSecretStatus(db, actor, SEARCH_KEY_SECRET);
}

/** Owner only. Saves the Exa key, encrypted. */
export async function saveSearchKey(
  db: Db,
  ring: KeyRing,
  actor: Actor,
  apiKey: string,
): Promise<void> {
  assertAllowed(actor, "settings.manage");
  const key = apiKey.trim();
  if (!KEY_FORMAT.test(key)) {
    throw new CoreError("invalid_input", "Paste the API key from your Exa dashboard.", "apiKey");
  }
  await saveSecret(db, ring, actor, SEARCH_KEY_SECRET, key);
}

/** Owner only. Removes the key. The Research agent cannot search until a new one is saved. */
export async function removeSearchKey(db: Db, actor: Actor): Promise<void> {
  assertAllowed(actor, "settings.manage");
  await deleteSecret(db, actor, SEARCH_KEY_SECRET);
}

/**
 * The key, decrypted at the moment of a search. Server code only: it goes to the search service
 * and nowhere else. It never goes to a model, a log or an answer. Null when none is saved.
 */
export function loadSearchKey(db: Db, ring: KeyRing): Promise<string | null> {
  return useSecret(db, ring, SEARCH_KEY_SECRET);
}
