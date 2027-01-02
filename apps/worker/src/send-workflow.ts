import { WorkflowEntrypoint, type WorkflowEvent, type WorkflowStep } from "cloudflare:workers";
import { NonRetryableError } from "cloudflare:workflows";
import {
  CoreError,
  failIssue,
  finishIssue,
  loadContactConfig,
  loadPostalAddress,
  loadSendingConfig,
  loadSendJob,
  markIssueSending,
  readBroadcastId,
  readTopicResendId,
  resolveTopicId,
  saveBroadcastId,
  saveEmailLinks,
} from "@altpress/core";
import { createKeyRing } from "@altpress/crypto";
import { createDb } from "@altpress/db";
import { renderEmail } from "@altpress/editor";
import {
  createResendBroadcasts,
  EmailError,
  newsletterFrame,
  type ResendBroadcasts,
} from "@altpress/email";
import { gateFetch } from "./resend-gate";
import type { Begin } from "./send-lock";
import { siteInfo } from "./site";
import { syncSubscribers } from "./subscriber-sync";

export interface SendParams {
  issueId: string;
  /** Which try this run belongs to. Missing means the first try (0). */
  attempt?: number;
}

/** What a run asks of the lock. The real one is the `SendLock` object of this issue. */
export interface LockClient {
  created(): Promise<void>;
  begin(): Promise<Begin>;
  sent(): Promise<void>;
}

export interface SendDeps {
  lock: LockClient;
  /** The Resend calls for a key. The real ones go through the ResendGate. */
  broadcasts: (apiKey: string) => ResendBroadcasts;
  /** Makes Resend contacts for readers who confirmed a moment ago. Best effort. */
  sync: () => Promise<unknown>;
}

const RETRIES = { retries: { limit: 4, delay: "20 seconds", backoff: "exponential" } } as const;
const NOT_SURE =
  "We could not tell whether the email went out. Check your broadcasts in Resend before you try again.";

/** What the writer reads when a run ends badly. It never holds a key, an address or post text. */
function words(error: unknown): string {
  if (error instanceof EmailError || error instanceof NonRetryableError) return error.message;
  return "The send stopped because of a problem on our side. Try again.";
}

/**
 * The steps of one send, apart from the class so a test can run them with a fake step and fakes
 * for Resend and the lock (docs/ARCHITECTURE.md > How a newsletter issue goes out).
 *
 * Safe to run again at any point. The lock lets only one run send. A run that finds an earlier
 * try already began to send asks Resend whether the broadcast is still a draft before it sends.
 * When something fails for good, the issue is marked `failed` with a plain sentence.
 */
export async function runSendIssue(
  env: Pick<Env, "DB" | "MASTER_KEY" | "SITE_URL"> & { FINGERPRINT_KEY?: string },
  params: SendParams,
  step: Pick<WorkflowStep, "sleepUntil" | "do">,
  deps: SendDeps,
): Promise<void> {
  const db = createDb(env.DB);
  const ring = createKeyRing([{ version: 1, key: env.MASTER_KEY }]);
  const { issueId } = params;
  const attempt = params.attempt ?? 0;
  let sending = false;

  try {
    const plan = await step.do("check the issue", async () => {
      const job = await loadSendJob(db, issueId, attempt);
      if (job === "done") return { go: false as const };
      if (job === "post_gone") {
        await failIssue(db, issueId, "The post is no longer live, so nothing was sent.", attempt);
        return { go: false as const };
      }
      if (job.readers === 0) {
        await failIssue(db, issueId, "No reader has confirmed, so nobody was emailed.", attempt);
        return { go: false as const };
      }
      await markIssueSending(db, issueId, attempt);
      return { go: true as const, at: job.scheduledFor ? job.scheduledFor.toISOString() : null };
    });
    if (!plan.go) return;

    if (plan.at && new Date(plan.at).getTime() > Date.now()) {
      await step.sleepUntil("wait for the send time", new Date(plan.at));
    }

    await step.do("add new readers to Resend", RETRIES, async () => {
      await deps.sync();
    });

    await step.do("make the broadcast", RETRIES, async () => {
      const job = await loadSendJob(db, issueId, attempt);
      // The post may have come down while this run slept. A person who unpublishes means "stop".
      if (job === "post_gone")
        throw new NonRetryableError("The post is no longer live, so nothing was sent.");
      if (job === "done") return;
      if (await readBroadcastId(db, ring, issueId)) {
        await deps.lock.created();
        return;
      }
      const [sendingConfig, contact] = await Promise.all([
        loadSendingConfig(db, ring),
        loadContactConfig(db, ring),
      ]);
      if (!sendingConfig || !contact) {
        throw new NonRetryableError(
          "Resend is not set up: the key, the segment or the sender address is missing.",
        );
      }
      // Every email goes to one topic. An issue queued before topics existed picks the only topic.
      let resendTopicId: string | null;
      try {
        const topicId = job.topicId ?? (await resolveTopicId(db));
        resendTopicId = await readTopicResendId(db, ring, topicId);
      } catch (error) {
        throw new NonRetryableError(error instanceof CoreError ? error.message : words(error));
      }
      if (!resendTopicId) {
        throw new NonRetryableError(
          "The topic for this email is gone. Add a topic in Settings, Email sending, then try again.",
        );
      }
      const postalAddress = await loadPostalAddress(db);
      if (postalAddress === "") {
        throw new NonRetryableError(
          "Add your postal address in Settings, Email sending, then try again.",
        );
      }
      const origin = env.SITE_URL.replace(/\/+$/, "");
      let doc: unknown;
      try {
        doc = JSON.parse(job.content);
      } catch {
        throw new NonRetryableError("The post text could not be read.");
      }
      let email: { html: string; text: string; links: string[] };
      try {
        email = renderEmail({
          frame: newsletterFrame,
          title: job.title,
          preview: job.emailPreview,
          doc,
          siteName: (await siteInfo(env)).siteName,
          origin,
          postUrl: `${origin}/${job.slug}`,
          postalAddress,
          trackIssueId: issueId,
        });
      } catch {
        throw new NonRetryableError("The site address in the settings is not a web address.");
      }
      // The links must be saved before the email can go out, or a click would find nothing.
      await saveEmailLinks(db, issueId, email.links);
      try {
        const id = await deps.broadcasts(sendingConfig.apiKey).createBroadcast({
          segmentId: contact.segmentId,
          topicId: resendTopicId,
          from: sendingConfig.from,
          subject: job.emailSubject || job.title,
          html: email.html,
          text: email.text,
          name: `Issue ${issueId}`,
        });
        await saveBroadcastId(db, ring, issueId, id, env.FINGERPRINT_KEY);
      } catch (error) {
        if (error instanceof EmailError && !error.retryable) {
          throw new NonRetryableError(error.message);
        }
        throw error;
      }
      await deps.lock.created();
    });

    await step.do("send the broadcast", RETRIES, async () => {
      // A person may have cancelled while this run slept, or tried again (a later run owns it now).
      if ((await loadSendJob(db, issueId, attempt)) === "done") return;
      const config = await loadSendingConfig(db, ring);
      const broadcastId = await readBroadcastId(db, ring, issueId);
      if (!config || !broadcastId) throw new NonRetryableError("The broadcast was not found.");
      const resend = deps.broadcasts(config.apiKey);
      const answer = await deps.lock.begin();
      // The lock says a person stopped the send before it began. The cancel marks the issue.
      if (answer === "cancelled") return;
      if (answer !== "done") {
        sending = true;
        try {
          // An earlier try may have sent it. Resend says `draft` only while nothing has gone out.
          if (answer === "go" || (await resend.getBroadcastStatus(broadcastId)) === "draft") {
            await resend.sendBroadcast(broadcastId);
          }
        } catch (error) {
          if (error instanceof EmailError && !error.retryable) {
            throw new NonRetryableError(error.message);
          }
          throw error;
        }
        await deps.lock.sent();
      }
      await finishIssue(db, issueId, attempt);
    });
  } catch (error) {
    // After the send began, we cannot be sure it did not go out, so we say that and do not promise.
    await step.do("record the failure", async () => {
      await failIssue(db, issueId, sending ? NOT_SURE : words(error), attempt);
    });
    throw error;
  }
}

/** Emails one post to the readers at the time that was asked for. One run for each issue. */
export class SendIssue extends WorkflowEntrypoint<Env, SendParams> {
  override async run(event: Readonly<WorkflowEvent<SendParams>>, step: WorkflowStep) {
    const gate = gateFetch(this.ctx.exports.ResendGate.getByName("resend"));
    await runSendIssue(this.env, event.payload, step, {
      lock: this.ctx.exports.SendLock.getByName(event.payload.issueId),
      broadcasts: (apiKey) => createResendBroadcasts({ apiKey, fetch: gate }),
      sync: () => syncSubscribers(this.env, { fetchFn: gate }),
    });
  }
}
