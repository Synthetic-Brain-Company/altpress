import { ApiProblem, call } from "./settings-api";

export interface InviteBatch {
  sent: number;
  failed: number;
  waiting: number;
  problem: string | null;
}

const BASE = "/api/v1/invites";

/** How the page sees the sending: who waits, who has a link, and the background run. */
export type InviteKind = "invite" | "reminder";

export interface InviteStatus {
  /** People who were never emailed. */
  waiting: number;
  live: number;
  /** People who did not click and can get the one reminder (D-107). */
  reminders: number;
  run: {
    state: "idle" | "running";
    kind: InviteKind | null;
    startedAt: string | null;
    last: {
      sent: number;
      failed: number;
      problem: string | null;
      endedAt: string;
      kind: InviteKind;
    } | null;
  };
}

export const invitesApi = {
  status: () => call<{ data: InviteStatus }>("", {}, BASE).then((a) => a.data),
  /** Starts the background run: the first email, or the one reminder. It answers at once. */
  start: (kind: InviteKind = "invite") =>
    call<{ data: { started: boolean; waiting: number; running: boolean } }>(
      "/run",
      { method: "POST", body: JSON.stringify({ kind }) },
      BASE,
    ).then((a) => a.data),
  send: () =>
    call<{ data: InviteBatch }>("", { method: "POST", body: "{}" }, BASE).then((a) => a.data),
};

export interface InviteOutcome {
  sent: number;
  waiting: number;
  /** A plain sentence when it stopped because of a problem, else null. */
  message: string | null;
  stopped: "none" | "cancelled" | "problem";
}

/**
 * Asks the site to send the confirm email, 10 people at a time, until nobody is waiting. It stops
 * at the first problem (no key, Resend down, no connection) and on a request to stop. A call that
 * sends nobody and fails nobody also stops it, so it can never loop for ever.
 */
export async function sendInvites(
  send: () => Promise<InviteBatch>,
  onProgress: (sent: number, waiting: number) => void,
  signal?: AbortSignal,
): Promise<InviteOutcome> {
  let sent = 0;
  let waiting = 0;
  for (;;) {
    if (signal?.aborted) return { sent, waiting, message: null, stopped: "cancelled" };
    let batch: InviteBatch;
    try {
      batch = await send();
    } catch (error) {
      const message =
        error instanceof ApiProblem ? error.message : "Something went wrong. Try again.";
      return { sent, waiting, message, stopped: "problem" };
    }
    sent += batch.sent;
    waiting = batch.waiting;
    onProgress(sent, waiting);
    if (batch.problem !== null)
      return { sent, waiting, message: batch.problem, stopped: "problem" };
    if (batch.waiting === 0) return { sent, waiting, message: null, stopped: "none" };
    if (batch.sent + batch.failed === 0) {
      return {
        sent,
        waiting,
        message: "Nobody could be sent to right now. Try again in a few minutes.",
        stopped: "problem",
      };
    }
  }
}

/** One sentence for the end of a run. */
export function inviteSummary(outcome: InviteOutcome): string {
  const people = (n: number) => `${n.toLocaleString("en-GB")} ${n === 1 ? "person" : "people"}`;
  const first = `Confirmation emails sent to ${people(outcome.sent)}.`;
  return outcome.waiting > 0 ? `${first} ${people(outcome.waiting)} still waiting.` : first;
}
