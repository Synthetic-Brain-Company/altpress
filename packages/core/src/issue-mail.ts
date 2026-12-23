import { fingerprint } from "@altpress/crypto";
import {
  type Db,
  eq,
  inArray,
  issueMailEvents,
  issues,
  type MailEventKind,
  sql,
} from "@altpress/db";

/** How many emails of an issue Resend has reported on, by what happened to them. */
export interface DeliveryCounts {
  delivered: number;
  bounced: number;
  complained: number;
}

export const NO_DELIVERY: DeliveryCounts = { delivered: 0, bounced: 0, complained: 0 };

const MAX_EVENT_ID_LENGTH = 200;
const MAX_BROADCAST_ID_LENGTH = 200;
// D1 allows 100 bound values in a query. Chunks stay well below that.
const CHUNK = 50;

/** The fingerprint that is saved with a broadcast ID and looked up from a webhook call. */
export function broadcastFingerprint(fingerprintKey: string, broadcastId: string): Promise<string> {
  return fingerprint(fingerprintKey, `broadcast:${broadcastId}`);
}

/**
 * Counts one delivery fact from a signed Resend call, for the issue that owns the broadcast.
 * Safe to run twice: `eventId` (the call's `svix-id`) is the row's ID, so a repeat changes
 * nothing. A call about a broadcast that no issue owns is ignored. Returns whether it was counted.
 * The caller has checked the signature. Nothing here stores an address or the plain broadcast ID.
 */
export async function recordMailEvent(
  db: Db,
  fingerprintKey: string,
  event: { eventId: string; kind: MailEventKind; broadcastId: unknown },
): Promise<boolean> {
  const { eventId, broadcastId } = event;
  if (eventId === "" || eventId.length > MAX_EVENT_ID_LENGTH) return false;
  if (
    typeof broadcastId !== "string" ||
    broadcastId === "" ||
    broadcastId.length > MAX_BROADCAST_ID_LENGTH
  ) {
    return false;
  }
  const [issue] = await db
    .select({ id: issues.id })
    .from(issues)
    .where(eq(issues.broadcastFingerprint, await broadcastFingerprint(fingerprintKey, broadcastId)))
    .limit(1);
  if (!issue) return false;
  const inserted = await db
    .insert(issueMailEvents)
    .values({ id: eventId, issueId: issue.id, kind: event.kind })
    .onConflictDoNothing()
    .returning({ id: issueMailEvents.id });
  return inserted.length > 0;
}

/** The delivery numbers of these issues, in as few queries as D1 allows. */
export async function loadDeliveryCounts(
  db: Db,
  issueIds: string[],
): Promise<Map<string, DeliveryCounts>> {
  const counts = new Map<string, DeliveryCounts>();
  for (let start = 0; start < issueIds.length; start += CHUNK) {
    const chunk = issueIds.slice(start, start + CHUNK);
    const rows = await db
      .select({
        issueId: issueMailEvents.issueId,
        kind: issueMailEvents.kind,
        total: sql<number>`count(*)`,
      })
      .from(issueMailEvents)
      .where(inArray(issueMailEvents.issueId, chunk))
      .groupBy(issueMailEvents.issueId, issueMailEvents.kind);
    for (const row of rows) {
      const entry = counts.get(row.issueId) ?? { ...NO_DELIVERY };
      entry[row.kind] = Number(row.total);
      counts.set(row.issueId, entry);
    }
  }
  return counts;
}
