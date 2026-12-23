import { fingerprint } from "@altpress/crypto";
import { consents, type Db, eq, erasedEmails, subscribers } from "@altpress/db";
import { activityInsert } from "./activity";
import { CoreError } from "./errors";
import { type Actor, assertAllowed } from "./permissions";

const ID_PATTERN = /^sub_[0-9A-Za-z]{24}$/;

export interface EraseDeps {
  /** The fingerprint key, for the one-way stamp of the address. */
  fingerprintKey: string;
  /** Removes the contact in Resend, or is null when Resend is not connected. */
  deleteContact: ((email: string) => Promise<void>) | null;
}

/** The stamp of an address: the same address always gives the same stamp, and it cannot be turned back. */
export function erasedStamp(fingerprintKey: string, email: string): Promise<string> {
  return fingerprint(fingerprintKey, `erased:${email.trim().toLowerCase()}`);
}

/** Was this address erased? For an import, or anything else that adds people without their own click. */
export async function wasErased(db: Db, fingerprintKey: string, email: string): Promise<boolean> {
  const [row] = await db
    .select({ fingerprint: erasedEmails.fingerprint })
    .from(erasedEmails)
    .where(eq(erasedEmails.fingerprint, await erasedStamp(fingerprintKey, email)));
  return Boolean(row);
}

/**
 * Erases one reader (D-094): from Resend, then from the database. Owner only, and never a key.
 *
 * Resend goes first. If Resend fails, nothing changes here and the owner can try again, so a reader
 * is never gone from our list while their address is still at Resend. If the database step fails
 * after Resend worked, trying again is safe: Resend treats a missing contact as removed.
 *
 * What is deleted: the reader, and every consent answer of the reader. What stays: a one-way stamp
 * of the address, and the log entry (the reader's ID and old status, never the address).
 */
export async function eraseSubscriber(
  db: Db,
  actor: Actor,
  subscriberId: string,
  deps: EraseDeps,
): Promise<void> {
  assertAllowed(actor, "subscribers.erase");
  if (!ID_PATTERN.test(subscriberId)) throw notFound();
  const [row] = await db.select().from(subscribers).where(eq(subscribers.id, subscriberId));
  if (!row) throw notFound();

  // A reader who was never made a contact has nothing at Resend to remove.
  if (row.resendSyncedAt) {
    if (!deps.deleteContact) {
      throw new CoreError(
        "conflict",
        "Add your Resend key again first, so this reader can be removed from Resend too.",
      );
    }
    await deps.deleteContact(row.email);
  }

  const stamp = await erasedStamp(deps.fingerprintKey, row.email);
  await db.batch([
    db.insert(erasedEmails).values({ fingerprint: stamp }).onConflictDoNothing(),
    db.delete(consents).where(eq(consents.subscriberId, row.id)),
    db.delete(subscribers).where(eq(subscribers.id, row.id)),
    activityInsert(db, actor, {
      action: "subscriber.erased",
      targetType: "subscriber",
      targetId: row.id,
      details: { status: row.status },
    }),
  ]);
}

function notFound() {
  return new CoreError("not_found", "No reader has this ID.");
}
