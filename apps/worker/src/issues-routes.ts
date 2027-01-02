import {
  CoreError,
  cancelIssue,
  checkSenderDomain,
  getIssueReport,
  type IssueItem,
  listIssues,
  loadEmailPreview,
  loadPostalAddress,
  retryIssue,
  sendIssue,
  sendTestEmail,
  TEST_EMAIL_LIMIT,
  TestEmailLimitError,
} from "@altpress/core";
import { createKeyRing } from "@altpress/crypto";
import { createDb } from "@altpress/db";
import { excerpt, renderEmail, UNSUBSCRIBE_PLACEHOLDER } from "@altpress/editor";
import { createResendAdmin, EmailError, newsletterFrame } from "@altpress/email";
import { type Context, Hono } from "hono";
import { z } from "zod";
import { emailFor } from "./email";
import { type OwnerEnvironment, staffGuard } from "./owner-guard";
import { siteOrigin } from "./reader";
import { gateFetch } from "./resend-gate";
import { startSendWorkflow } from "./send-start";
import { siteInfo } from "./site";

function error(code: string, message: string, field: string | null = null) {
  return { error: { code, message, field } };
}

function refuse(issue: z.core.$ZodIssue | undefined) {
  return error(
    "invalid_input",
    issue?.message ?? "Check the values and try again.",
    issue?.path.join(".") || null,
  );
}

// The time is optional (ISO 8601). Without it the email goes out as soon as the send starts.
// packages/core checks the time and the post.
const sendBody = z
  .object({
    postId: z.string().min(1).max(64),
    scheduledAt: z.string().max(40).optional(),
    topicId: z.string().min(1).max(64).optional(),
  })
  .strict();

const testBody = z.object({ postId: z.string().min(1).max(64) }).strict();

const listQuery = z.object({
  postId: z.string().min(1).max(64).optional(),
  cursor: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
});

/** The shape the API sends. Times are ISO 8601 in UTC. */
function present(item: IssueItem) {
  return {
    id: item.id,
    postId: item.postId,
    postTitle: item.postTitle,
    status: item.status,
    scheduledFor: item.scheduledFor ? item.scheduledFor.toISOString() : null,
    sentAt: item.sentAt ? item.sentAt.toISOString() : null,
    recipientCount: item.recipientCount,
    failure: item.failure,
    ...(item.delivery ? { delivery: item.delivery } : {}),
    ...(item.clicks ? { clicks: item.clicks } : {}),
    createdAt: item.createdAt.toISOString(),
  };
}

/**
 * Issue routes at /api/v1/issues. An Owner or Editor with a session, or a key with `send:request`
 * (a key never sends: its ask waits for a person). packages/core has the last word on every call.
 */
export function issuesRoutes(
  options: { resendFetch?: (c: Context<OwnerEnvironment>) => typeof fetch } = {},
) {
  const app = new Hono<OwnerEnvironment>();
  app.use("*", staffGuard());
  app.use("*", async (c, next) => {
    await next();
    c.header("cache-control", "no-store");
  });

  app.get("/", async (c) => {
    const parsed = listQuery.safeParse(c.req.query());
    if (!parsed.success) return c.json(refuse(parsed.error.issues[0]), 400);
    const { items, nextCursor } = await listIssues(createDb(c.env.DB), c.get("actor"), parsed.data);
    return c.json({ data: items.map(present), nextCursor });
  });

  /**
   * Is the sender address on a domain that Resend has verified? Advice for the panel that sends:
   * it blocks nothing. A person only (an Owner or an Editor). The answer holds no key.
   */
  app.get("/sender-check", async (c) => {
    const fetchFn = options.resendFetch
      ? options.resendFetch(c)
      : gateFetch(c.executionCtx.exports.ResendGate.getByName("resend"));
    const check = await checkSenderDomain(
      createDb(c.env.DB),
      createKeyRing([{ version: 1, key: c.env.MASTER_KEY }]),
      c.get("actor"),
      (apiKey) => createResendAdmin({ apiKey, fetch: fetchFn }).listDomains(),
    );
    return c.json(check);
  });

  /**
   * Asks to email a live post to the confirmed readers. A person with the right role: 201 with the
   * queued issue and its send run starts. A key with `send:request`: 202 with the approval request, and nothing is queued
   * until a person approves. `Idempotency-Key` makes a retry safe: the same issue comes back.
   */
  /** One issue with its delivery and click numbers and each link (D-167). Same rules as the list. */
  app.get("/:id", async (c) => {
    const { issue, links } = await getIssueReport(
      createDb(c.env.DB),
      c.get("actor"),
      c.req.param("id"),
    );
    return c.json({ data: { ...present(issue), links } });
  });

  app.post("/", async (c) => {
    const parsed = sendBody.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json(refuse(parsed.error.issues[0]), 400);
    const key = c.req.header("idempotency-key") ?? undefined;
    const result = await sendIssue(
      createDb(c.env.DB),
      createKeyRing([{ version: 1, key: c.env.MASTER_KEY }]),
      c.get("actor"),
      parsed.data.postId,
      { scheduledAt: parsed.data.scheduledAt, idempotencyKey: key, topicId: parsed.data.topicId },
    );
    if (result.outcome === "waiting") {
      return c.json(
        {
          approval: {
            id: result.approval.id,
            status: "waiting",
            scheduledFor: result.approval.scheduledFor?.toISOString() ?? null,
          },
        },
        202,
      );
    }
    // The run waits for the send time itself. A start that fails is caught by the 5-minute clock.
    await startSendWorkflow(() => c.executionCtx, result.issue.id);
    return c.json(present(result.issue), 201);
  });

  /**
   * The post as an email, built and not sent, for the email preview screen. A person only (an
   * Owner or an Editor). It changes nothing. The unsubscribe link points at the site's home page,
   * because the real one is made by Resend for each reader.
   */
  app.post("/preview", async (c) => {
    const parsed = testBody.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json(refuse(parsed.error.issues[0]), 400);
    const origin = siteOrigin(c.env.SITE_URL);
    const { siteName } = await siteInfo(c.env);
    const job = await loadEmailPreview(createDb(c.env.DB), c.get("actor"), parsed.data.postId);
    let doc: unknown;
    try {
      doc = JSON.parse(job.content);
    } catch {
      throw new CoreError("conflict", "The post text could not be read.");
    }
    const preview = job.emailPreview.trim() || excerpt(doc, 140);
    const email = renderEmail({
      frame: newsletterFrame,
      title: job.title,
      preview,
      doc,
      siteName,
      origin,
      postUrl: `${origin}/${job.slug}`,
      postalAddress: await loadPostalAddress(createDb(c.env.DB)),
    });
    const home = `${origin}/`;
    return c.json({
      subject: job.emailSubject.trim() || job.title,
      preview,
      html: email.html.split(UNSUBSCRIBE_PLACEHOLDER).join(home),
      text: email.text.split(UNSUBSCRIBE_PLACEHOLDER).join(home),
    });
  });

  /**
   * Sends the post as an email to the signed-in person's own address, so they can see it before
   * the readers do. The address is never taken from the request. A key is refused.
   */
  app.post("/test", async (c) => {
    const parsed = testBody.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json(refuse(parsed.error.issues[0]), 400);
    const origin = siteOrigin(c.env.SITE_URL);
    const { siteName } = await siteInfo(c.env);
    try {
      await sendTestEmail(createDb(c.env.DB), c.get("actor"), parsed.data.postId, async (job) => {
        let doc: unknown;
        try {
          doc = JSON.parse(job.content);
        } catch {
          throw new CoreError("conflict", "The post text could not be read.");
        }
        const email = renderEmail({
          frame: newsletterFrame,
          title: job.title,
          preview: job.emailPreview,
          doc,
          siteName,
          origin,
          postUrl: `${origin}/${job.slug}`,
          // A test shows the footer as the readers will see it. It does not need the address.
          postalAddress: await loadPostalAddress(createDb(c.env.DB)),
        });
        // The real unsubscribe address is made by Resend for each reader. A test has none.
        const home = `${origin}/`;
        const gate =
          c.env.ENV === "test"
            ? undefined
            : gateFetch(c.executionCtx.exports.ResendGate.getByName("resend"));
        await emailFor(c.env, gate).send({
          to: job.to,
          subject: `[Test] ${job.emailSubject || job.title}`,
          text: email.text.split(UNSUBSCRIBE_PLACEHOLDER).join(home),
          html: email.html.split(UNSUBSCRIBE_PLACEHOLDER).join(home),
          idempotencyKey: `test-${crypto.randomUUID()}`,
        });
      });
    } catch (caught) {
      if (caught instanceof EmailError) {
        return c.json(error("email_failed", caught.message), 502);
      }
      if (caught instanceof TestEmailLimitError) {
        const minutes = Math.ceil(caught.retryAfterSeconds / 60);
        return c.json(
          error(
            "rate_limited",
            `You have sent ${TEST_EMAIL_LIMIT} test emails in the last hour. Try again in ${minutes} ${minutes === 1 ? "minute" : "minutes"}.`,
          ),
          429,
          { "retry-after": String(caught.retryAfterSeconds) },
        );
      }
      throw caught;
    }
    return c.json({ sent: true });
  });

  /**
   * Stops an email that has not begun to go out (for example one waiting for its send time). A
   * person only: an Owner or an Editor. The send lock has the last word, so an email that is
   * already on its way cannot be cancelled.
   */
  app.post("/:id/cancel", async (c) => {
    const id = c.req.param("id");
    const issue = await cancelIssue(
      createDb(c.env.DB),
      c.get("actor"),
      id,
      c.executionCtx.exports.SendLock.getByName(id),
    );
    return c.json(present(issue));
  });

  /**
   * Starts a failed or cancelled send again, as a new try. A person only. The post is still
   * emailed once: the send picks up where it stopped and asks Resend before it sends.
   */
  app.post("/:id/retry", async (c) => {
    const id = c.req.param("id");
    const { issue, attempt } = await retryIssue(
      createDb(c.env.DB),
      c.get("actor"),
      id,
      c.executionCtx.exports.SendLock.getByName(id),
    );
    await startSendWorkflow(() => c.executionCtx, issue.id, attempt);
    return c.json(present(issue));
  });

  app.onError((caught, c) => {
    if (caught instanceof CoreError) {
      const status = (
        { invalid_input: 400, not_allowed: 403, not_found: 404, conflict: 409 } as const
      )[caught.code];
      return c.json(error(caught.code, caught.message, caught.field), status);
    }
    if (caught instanceof EmailError) {
      return c.json(error("email_failed", caught.message), 502);
    }
    console.error("Unhandled error:", caught.name);
    return c.json(error("internal_error", "Something went wrong on our side. Try again."), 500);
  });

  return app;
}
