import {
  type ApprovalRecord,
  CoreError,
  decideApproval,
  issueForApproval,
  listApprovals,
} from "@altpress/core";
import { createDb } from "@altpress/db";
import { Hono } from "hono";
import { z } from "zod";
import { type OwnerEnvironment, reviewerGuard } from "./owner-guard";
import { startPublishWorkflow } from "./schedule";
import { startSendWorkflow } from "./send-start";

function error(code: string, message: string, field: string | null = null) {
  return { error: { code, message, field } };
}

const listQuery = z.object({
  status: z.string().max(20).optional(),
  cursor: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
});

/** The shape the API sends. Times are ISO 8601 in UTC. The preview is plain text from the requester. */
function present(approval: ApprovalRecord) {
  return {
    id: approval.id,
    kind: approval.kind,
    status: approval.status,
    targetType: approval.targetType,
    targetId: approval.targetId,
    title: approval.title,
    willHappen: approval.willHappen,
    preview: approval.preview,
    requestedBy: {
      type: approval.requestedByType,
      id: approval.requestedById,
      name: approval.requestedByName,
    },
    scheduledFor: approval.scheduledFor?.toISOString() ?? null,
    decidedAt: approval.decidedAt?.toISOString() ?? null,
    createdAt: approval.createdAt.toISOString(),
    expiresAt: approval.expiresAt.toISOString(),
  };
}

/**
 * Approval routes at /api/v1/approvals. Only a signed-in owner or editor may list or decide.
 * Never a key: a key cannot approve anything, least of all its own request.
 */
export function approvalsRoutes() {
  const app = new Hono<OwnerEnvironment>();
  app.use("*", reviewerGuard());

  app.get("/", async (c) => {
    const parsed = listQuery.safeParse(c.req.query());
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      return c.json(
        error(
          "invalid_input",
          issue?.message ?? "Check the values and try again.",
          issue?.path.join(".") || null,
        ),
        400,
      );
    }
    const { items, nextCursor, counts } = await listApprovals(
      createDb(c.env.DB),
      c.get("actor"),
      parsed.data,
    );
    return c.json({ data: items.map(present), nextCursor, counts });
  });

  for (const [verb, decision] of [
    ["approve", "approved"],
    ["reject", "rejected"],
  ] as const) {
    app.post(`/:id/${verb}`, async (c) => {
      const approval = await decideApproval(
        createDb(c.env.DB),
        c.get("actor"),
        c.req.param("id"),
        decision,
      );
      // A request for a time in the future that a person just approved: start the run that waits for it.
      if (
        approval.status === "approved" &&
        approval.kind === "posts.publish" &&
        approval.scheduledFor &&
        approval.scheduledFor > new Date()
      ) {
        await startPublishWorkflow(() => c.executionCtx, approval.targetId, approval.scheduledFor);
      }
      // An approved request to send: the issue was just queued, so start its run.
      if (approval.status === "approved" && approval.kind === "issues.send") {
        const issueId = await issueForApproval(createDb(c.env.DB), approval.id);
        if (issueId) await startSendWorkflow(() => c.executionCtx, issueId);
      }
      return c.json(present(approval));
    });
  }

  app.onError((caught, c) => {
    if (caught instanceof CoreError) {
      const status = (
        { invalid_input: 400, not_allowed: 403, not_found: 404, conflict: 409 } as const
      )[caught.code];
      return c.json(error(caught.code, caught.message, caught.field), status);
    }
    console.error("Unhandled error:", caught.name);
    return c.json(error("internal_error", "Something went wrong on our side. Try again."), 500);
  });

  return app;
}
