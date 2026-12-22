import { issueAttempt, listStaleIssues } from "@altpress/core";
import type { Db } from "@altpress/db";
import type { SendParams } from "./send-workflow";

/** The part of the execution context that starts a send run. */
export interface SendStarter {
  exports?: {
    SendIssue?: { create(options: { id: string; params: SendParams }): Promise<unknown> };
  };
}

/**
 * Starts the run that sends one issue. The run's ID is the issue's ID (with the try number after
 * it from the second try on), so a second start for the same try is refused by Cloudflare: one
 * try, one run. That refusal, and any other failure, is logged and not shown. Nothing is lost: the
 * 5-minute clock starts a run for an issue that waited too long. The log holds no post text and
 * no address.
 */
export async function startSendWorkflow(
  getContext: () => SendStarter,
  issueId: string,
  attempt = 0,
): Promise<void> {
  try {
    await getContext().exports?.SendIssue?.create(
      attempt === 0
        ? { id: issueId, params: { issueId } }
        : { id: `${issueId}-${attempt}`, params: { issueId, attempt } },
    );
  } catch {
    console.error(
      "Could not start the send run. It may already be running, or the clock will start it.",
    );
  }
}

/** The 5-minute clock's part: a run for each issue that has been `queued` too long. */
export async function startStaleSends(
  db: Db,
  getContext: () => SendStarter,
  now: Date = new Date(),
): Promise<void> {
  for (const issueId of await listStaleIssues(db, now)) {
    await startSendWorkflow(getContext, issueId, await issueAttempt(db, issueId));
  }
}
