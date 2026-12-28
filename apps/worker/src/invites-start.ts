import type { InviteRunParams } from "./invites-workflow";

/** The part of the execution context that starts a background run. */
export interface InvitesStarter {
  exports?: {
    SendInvites?: { create(options: { id: string; params: InviteRunParams }): Promise<unknown> };
  };
}

/**
 * Starts the background run. The Workflow's concurrency limit is 1, so a second run waits for the
 * first. Returns false when it could not start, and the caller says so. The log holds no address.
 */
export async function startInvitesWorkflow(
  getContext: () => InvitesStarter,
  params: InviteRunParams,
  now: Date = new Date(),
): Promise<boolean> {
  try {
    const workflow = getContext().exports?.SendInvites;
    // No workflow bound means nothing will run, so say so instead of pretending it started.
    if (!workflow) throw new Error("The SendInvites workflow is not available.");
    await workflow.create({ id: `invites-${now.getTime()}`, params });
    return true;
  } catch {
    console.error("Could not start the confirmation emails run.");
    return false;
  }
}
