import { WorkflowEntrypoint, type WorkflowEvent, type WorkflowStep } from "cloudflare:workers";
import { publishDue } from "@altpress/core";
import { createDb } from "@altpress/db";

/** What a run needs: the post, and the time it should go live (ISO 8601, UTC). */
export interface PublishParams {
  postId: string;
  at: string;
}

/** The two steps of a run, apart from the class so a test can run them with a fake clock. */
export async function waitAndPublish(
  env: Pick<Env, "DB">,
  params: PublishParams,
  step: Pick<WorkflowStep, "sleepUntil" | "do">,
): Promise<void> {
  await step.sleepUntil("wait for the time", new Date(params.at));
  await step.do("publish", async () => {
    return await publishDue(createDb(env.DB), new Date(), params.postId);
  });
}

/**
 * Sleeps until the time a person picked, then makes that one post live. It costs nothing while it
 * sleeps. It does not decide anything: `publishDue` only publishes a post that is still scheduled
 * and whose time has come. If the post was cancelled, deleted, or moved to a later time, this
 * run finds nothing to do. The 5-minute cron (see `scheduled` in worker.ts) catches any miss.
 */
export class PublishWorkflow extends WorkflowEntrypoint<Env, PublishParams> {
  override async run(event: Readonly<WorkflowEvent<PublishParams>>, step: WorkflowStep) {
    await waitAndPublish(this.env, event.payload, step);
  }
}
