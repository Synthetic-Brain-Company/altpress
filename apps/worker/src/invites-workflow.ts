import { WorkflowEntrypoint, type WorkflowEvent, type WorkflowStep } from "cloudflare:workers";
import { NonRetryableError } from "cloudflare:workflows";
import { type Actor, type InviteKind, recordInviteRunEnded } from "@altpress/core";
import { createDb, eq, user } from "@altpress/db";
import { type InviteBatch, sendInviteBatch } from "./invite-batch";
import { gateFetch } from "./resend-gate";

/** Who pressed the button. The run acts as that owner, and checks they still are one. */
export interface InviteRunParams {
  ownerId: string;
  /** The first email (the default) or the one reminder (D-107). */
  kind?: InviteKind;
}

/** Each step sends to this many people. A run has at most `MAX_STEPS` of them (50,000 people). */
export const INVITES_PER_STEP = 50;
export const MAX_STEPS = 1000;

const RETRIES = { retries: { limit: 2, delay: "10 seconds", backoff: "exponential" } } as const;

/**
 * The steps of one background run, apart from the class so a test can run them with a fake step
 * (D-105). Each step claims the next people and sends their email through `sendBatch`, so a crash
 * or a deploy carries on from the last finished step. It stops when nobody is waiting, at the first
 * problem, or after `MAX_STEPS` steps. It always writes how it ended. Safe to run twice: a person
 * with a working link is never claimed again.
 */
export async function runSendInvites(
  env: Pick<Env, "DB">,
  params: InviteRunParams,
  step: Pick<WorkflowStep, "do">,
  sendBatch: (actor: Actor, limit: number) => Promise<InviteBatch>,
): Promise<void> {
  const db = createDb(env.DB);
  const actor: Actor = { type: "user", id: params.ownerId, role: "owner" };
  let sent = 0;
  let failed = 0;
  let problem: string | null = null;
  try {
    await step.do("check the owner", async () => {
      const [row] = await db
        .select({ role: user.role })
        .from(user)
        .where(eq(user.id, params.ownerId));
      if (row?.role !== "owner")
        throw new NonRetryableError("Only the owner can send these emails.");
    });
    for (let i = 0; i < MAX_STEPS; i += 1) {
      const batch = await step.do(`send part ${i + 1}`, RETRIES, async () =>
        sendBatch(actor, INVITES_PER_STEP),
      );
      if (!batch.ok) {
        problem = batch.message;
        break;
      }
      sent += batch.sent;
      failed += batch.failed;
      if (batch.problem !== null) {
        problem = batch.problem;
        break;
      }
      // Nothing left, or nobody could be claimed (another run took them): this run is done.
      if (batch.waiting === 0 || batch.sent + batch.failed === 0) break;
    }
  } catch (error) {
    problem =
      error instanceof NonRetryableError
        ? error.message
        : "The sending stopped because of a problem on our side. Press the button again to carry on.";
  }
  await step.do("write how it ended", async () => {
    await recordInviteRunEnded(db, actor, { sent, failed, problem }, params.kind ?? "invite");
  });
}

/** Sends the confirm email to everyone who is waiting, in the background. One run at a time. */
export class SendInvites extends WorkflowEntrypoint<Env, InviteRunParams> {
  override async run(event: Readonly<WorkflowEvent<InviteRunParams>>, step: WorkflowStep) {
    const gate = gateFetch(this.ctx.exports.ResendGate.getByName("resend"));
    await runSendInvites(this.env, event.payload, step, (actor, limit) =>
      sendInviteBatch(this.env, actor, gate, limit, event.payload.kind ?? "invite"),
    );
  }
}
