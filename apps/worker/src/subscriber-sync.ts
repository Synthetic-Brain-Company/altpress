import { listUnsyncedSubscribers, loadContactConfig, markSubscriberSynced } from "@altpress/core";
import { createKeyRing } from "@altpress/crypto";
import { createDb } from "@altpress/db";
import { createResendAdmin, EmailError, type ResendAdmin } from "@altpress/email";

/** Each run makes at most this many contacts. Resend takes 10 calls a second, and a run must stay short. */
const BATCH = 20;

/**
 * Makes a Resend contact for each reader who confirmed and has none yet (docs/PRD.md > How a
 * newsletter goes out, step 2). Runs right after a confirm and again on the 5-minute clock, so a
 * reader is not lost when Resend is down or the key is not saved yet. Safe to run twice.
 *
 * `admin` is for tests. A real site goes through the ResendGate (`fetchFn`), which spaces the calls.
 * Returns how many contacts were made. It never throws: a failure waits for the next run.
 */
export async function syncSubscribers(
  env: Env,
  options: { admin?: (apiKey: string) => ResendAdmin; fetchFn?: typeof fetch } = {},
): Promise<number> {
  const db = createDb(env.DB);
  let made = 0;
  try {
    const config = await loadContactConfig(
      db,
      createKeyRing([{ version: 1, key: env.MASTER_KEY }]),
    );
    if (!config) return 0;
    const admin =
      options.admin?.(config.apiKey) ??
      createResendAdmin({ apiKey: config.apiKey, fetch: options.fetchFn });
    for (const reader of await listUnsyncedSubscribers(db, BATCH)) {
      try {
        await admin.addContact(reader.email, config.segmentId);
      } catch (error) {
        // A bad key or segment, or a Resend outage, will fail for every reader. Stop and try later.
        if (error instanceof EmailError) return made;
        throw error;
      }
      await markSubscriberSynced(db, reader.id);
      made += 1;
    }
  } catch {
    // The errors above can hold nothing private, but the details are not needed. The next run retries.
  }
  return made;
}
