import {
  AGENT_NAMES,
  type AgentControlsChange,
  CoreError,
  getAgentUsage,
  saveAgentControls,
} from "@altpress/core";
import { createDb } from "@altpress/db";
import { Hono } from "hono";
import { z } from "zod";
import { type OwnerEnvironment, ownerGuard } from "./owner-guard";

function error(code: string, message: string, field: string | null = null) {
  return { error: { code, message, field } };
}

const agentChange = z
  .object({
    paused: z.boolean().optional(),
    monthlyCapCents: z.number().int().min(0).max(100_000).optional(),
  })
  .strict();

const controlsChange = z
  .object({
    allPaused: z.boolean().optional(),
    agents: z.partialRecord(z.enum(AGENT_NAMES), agentChange).optional(),
  })
  .strict();

/**
 * Helper agent controls at /api/v1/agents (D-111). Owner only, never a key: the pause switches and
 * the monthly caps are the owner's. No route here starts an agent.
 */
export function agentsRoutes() {
  const app = new Hono<OwnerEnvironment>();
  app.use(
    "*",
    ownerGuard({
      signIn: "Sign in to see the helper agents.",
      denied: "Only the owner can see or change the helper agents.",
    }),
  );
  app.use("*", async (c, next) => {
    await next();
    c.header("cache-control", "no-store");
  });

  /** What each agent spent this month, its cap and whether it is paused. */
  app.get("/", async (c) => {
    const usage = await getAgentUsage(createDb(c.env.DB), c.get("actor"));
    return c.json(usage);
  });

  /** Changes the kill switch, an agent's switch or its cap. Only the fields sent change. */
  app.patch("/", async (c) => {
    const body = await c.req.json().catch(() => null);
    const parsed = controlsChange.safeParse(body);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      return c.json(
        error(
          "invalid_input",
          "Send allPaused (true or false) and agents with paused or monthlyCapCents (a whole number of cents, 0 to 100000).",
          issue?.path.join(".") || null,
        ),
        400,
      );
    }
    const db = createDb(c.env.DB);
    try {
      await saveAgentControls(db, c.get("actor"), parsed.data as AgentControlsChange);
    } catch (problem) {
      if (problem instanceof CoreError) {
        const status = problem.code === "invalid_input" ? 400 : 403;
        return c.json(error(problem.code, problem.message, problem.field), status);
      }
      throw problem;
    }
    return c.json(await getAgentUsage(db, c.get("actor")));
  });

  return app;
}
