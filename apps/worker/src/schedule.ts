import type { PublishParams } from "./publish-workflow";

/** The part of the execution context that starts a Workflow. */
export interface WorkflowStarter {
  exports?: { PublishWorkflow?: { create(options: { params: PublishParams }): Promise<unknown> } };
}

/**
 * Starts the run that will publish a post at its time. If it cannot start, nothing is lost: the
 * 5-minute cron still publishes the post, a few minutes late. So a failure here is logged, not
 * shown to the person. The log holds no post text and no address.
 */
export async function startPublishWorkflow(
  getContext: () => WorkflowStarter,
  postId: string,
  at: Date,
): Promise<void> {
  try {
    await getContext().exports?.PublishWorkflow?.create({
      params: { postId, at: at.toISOString() },
    });
  } catch {
    console.error("Could not start the publish workflow. The cron will publish the post.");
  }
}
