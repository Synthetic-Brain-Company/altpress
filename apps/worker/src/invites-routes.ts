import {
  countLiveInvites,
  countRemindable,
  countWaitingInvites,
  type InviteKind,
  readInviteRun,
  recordInviteRunEnded,
  recordInviteRunStarted,
} from "@altpress/core";
import { createDb } from "@altpress/db";
import { type Context, Hono } from "hono";
import { z } from "zod";
import { inviteSetupProblem, sendInviteBatch } from "./invite-batch";
import { startInvitesWorkflow } from "./invites-start";
import { type OwnerEnvironment, ownerGuard } from "./owner-guard";
import { gateFetch } from "./resend-gate";

/** The ResendGate fetch, so calls are spaced under Resend's limit. In tests mail goes to the outbox. */
function gateFor(c: Context<OwnerEnvironment>): typeof fetch | undefined {
  return c.env.ENV === "test"
    ? undefined
    : gateFetch(c.executionCtx.exports.ResendGate.getByName("resend"));
}

/** The body of `POST /run`: which email to send. Left out, it is the first email. */
const runBody = z.object({ kind: z.enum(["invite", "reminder"]).default("invite") }).strict();

function error(code: string, message: string) {
  return { error: { code, message, field: null } };
}

/**
 * The confirm email for people who were imported (D-103). Owner only, with a session. A key is
 * refused. packages/core checks the role again and has the last word.
 *
 * - `GET /` says how many people are waiting for it.
 * - `POST /` sends it to the next few of them (10) and says how many went, how many failed and how
 *   many are still waiting. The dashboard calls it again until nobody is waiting. A retry is safe:
 *   a person who has a link that works is not sent another.
 */
export function invitesRoutes(
  options: { start?: (params: { ownerId: string; kind: InviteKind }) => Promise<boolean> } = {},
) {
  const app = new Hono<OwnerEnvironment>();
  app.use(
    "*",
    ownerGuard({
      signIn: "Sign in to send confirmation emails.",
      denied: "Only the owner can send confirmation emails.",
    }),
  );
  app.use("*", async (c, next) => {
    await next();
    c.header("cache-control", "no-store");
  });

  app.get("/", async (c) => {
    const db = createDb(c.env.DB);
    const actor = c.get("actor");
    const [waiting, live, reminders, run] = await Promise.all([
      countWaitingInvites(db, actor),
      countLiveInvites(db, actor),
      countRemindable(db, actor),
      readInviteRun(db, actor),
    ]);
    return c.json({ data: { waiting, live, reminders, run } });
  });

  /**
   * Starts the background run that sends the email to everyone who is waiting, and answers at once
   * with 202. The page then reads `GET /` to show progress. If a run is already going, or nobody
   * is waiting, nothing starts and `started` is false. `{ "kind": "reminder" }` sends the one
   * reminder to people whose link ended without a click (D-107). `waiting` is the count for it.
   */
  app.post("/run", async (c) => {
    const db = createDb(c.env.DB);
    const actor = c.get("actor");
    const text = await c.req.text();
    const parsed = runBody.safeParse(
      text.trim() === "" ? {} : await c.req.json().catch(() => null),
    );
    if (!parsed.success) {
      return c.json(error("invalid_input", 'The kind must be "invite" or "reminder".'), 400);
    }
    const { kind } = parsed.data;
    const problem = await inviteSetupProblem(c.env);
    if (problem) {
      return c.json(error(problem.code, problem.message), problem.code === "conflict" ? 409 : 503);
    }
    const waiting = await (kind === "reminder" ? countRemindable : countWaitingInvites)(db, actor);
    const run = await readInviteRun(db, actor);
    if (waiting === 0 || run.state === "running") {
      return c.json({ data: { started: false, waiting, running: run.state === "running" } });
    }
    // The start is written first, so the page sees "running" at once.
    await recordInviteRunStarted(db, actor, kind);
    const params = { ownerId: actor.type === "user" ? actor.id : "", kind };
    const started = await (options.start ?? ((p) => startInvitesWorkflow(() => c.executionCtx, p)))(
      params,
    );
    if (!started) {
      await recordInviteRunEnded(
        db,
        actor,
        { sent: 0, failed: 0, problem: "The sending could not start. Try again." },
        kind,
      );
      return c.json(
        error("unavailable", "We could not start sending. Try again in a minute."),
        503,
      );
    }
    return c.json({ data: { started: true, waiting, running: true } }, 202);
  });

  app.post("/", async (c) => {
    const result = await sendInviteBatch(c.env, c.get("actor"), gateFor(c));
    if (!result.ok) {
      return c.json(error(result.code, result.message), result.code === "conflict" ? 409 : 503);
    }
    const { ok: _ok, ...data } = result;
    return c.json({ data });
  });

  return app;
}
