import {
  type AiRun,
  exaSearch,
  type ModelProvider,
  type ResearchOutcome,
  runResearch,
  type SearchProvider,
  workersAiProvider,
} from "@altpress/agents";
import {
  CoreError,
  deleteResearchPack,
  deleteResearchPackForGood,
  emptyResearchTrash,
  getResearchPack,
  listResearchPacks,
  listResearchTrash,
  loadSearchKey,
  type ResearchPack,
  restoreResearchPack,
} from "@altpress/core";
import { createKeyRing } from "@altpress/crypto";
import { createDb } from "@altpress/db";
import { Hono } from "hono";
import { z } from "zod";
import { type OwnerEnvironment, researchGuard } from "./owner-guard";

function error(code: string, message: string, field: string | null = null) {
  return { error: { code, message, field } };
}

const runBody = z.object({ question: z.string().max(2000) }).strict();

export interface ResearchRouteOptions {
  /** Tests give a fake search. The real one is Exa, with the saved key. */
  search?: (apiKey: string) => SearchProvider;
  /** Tests give a fake model. The real one is Workers AI through AI Gateway. */
  model?: (env: Env) => ModelProvider;
}

/** What the answer shows of a pack. The pack holds no page text. */
function packBody(pack: ResearchPack) {
  return {
    id: pack.id,
    question: pack.question,
    summary: pack.summary,
    facts: pack.facts,
    unconfirmed: pack.unconfirmed,
    sources: pack.sources,
    createdAt: pack.createdAt.toISOString(),
  };
}

type Failed = Extract<ResearchOutcome, { ok: false }>["reason"];

const REFUSALS: Record<Failed, { status: 409 | 422 | 429 | 502; message: string }> = {
  paused: {
    status: 409,
    message: "The Research agent is paused. Turn it on in Agents, then try again.",
  },
  budget_reached: {
    status: 409,
    message:
      "The Research agent used its budget for this month. Raise it in Agents, then try again.",
  },
  no_sources: {
    status: 422,
    message: "No page was found for this question. Ask it in other words.",
  },
  search_refused: {
    status: 502,
    message: "Exa did not accept the saved key. Check the key in Agents, then try again.",
  },
  search_no_credit: {
    status: 502,
    message: "Your Exa account has no credit left. Add credit at Exa, then try again.",
  },
  search_rate_limited: {
    status: 429,
    message: "Exa is busy. Wait a minute, then try again.",
  },
  search_failed: { status: 502, message: "The search did not work. Try again in a minute." },
  search_bad_reply: {
    status: 502,
    message: "The search gave an answer we could not read. Try again.",
  },
  model_failed: { status: 502, message: "The writing step did not work. Try again in a minute." },
  model_bad_reply: {
    status: 502,
    message: "The writing step gave an answer we could not read. Try again.",
  },
};

/**
 * The Research agent at /api/v1/research (D-113). Owner and editor, never a key: only a person
 * starts an agent. The agent reads the web and writes a pack. It cannot publish, send or delete.
 */
export function researchRoutes(options: ResearchRouteOptions = {}) {
  const app = new Hono<OwnerEnvironment>();
  app.use("*", researchGuard());
  app.use("*", async (c, next) => {
    await next();
    c.header("cache-control", "no-store");
  });

  /** Asks a question. A run costs money, so `Idempotency-Key` makes a retry safe: the first pack comes back. */
  app.post("/", async (c) => {
    const parsed = runBody.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return c.json(error("invalid_input", "Send your question as question.", "question"), 400);
    }
    const db = createDb(c.env.DB);
    const actor = c.get("actor");
    const idempotencyKey = c.req.header("idempotency-key") ?? undefined;
    try {
      const apiKey = await loadSearchKey(
        db,
        createKeyRing([{ version: 1, key: c.env.MASTER_KEY }]),
      );
      if (apiKey === null) {
        return c.json(
          error(
            "search_key_missing",
            "Save your Exa key in Agents before you use the Research agent.",
          ),
          409,
        );
      }
      const run: AiRun = (model, input, extra) =>
        (c.env.AI as unknown as { run: AiRun }).run(model, input, extra);
      const outcome = await runResearch(
        db,
        actor,
        {
          search: (options.search ?? ((key) => exaSearch(fetch, key)))(apiKey),
          model: options.model ? options.model(c.env) : workersAiProvider(run),
        },
        { question: parsed.data.question, idempotencyKey },
      );
      if (!outcome.ok) {
        const refusal = REFUSALS[outcome.reason];
        const code =
          outcome.reason === "paused"
            ? "agent_paused"
            : outcome.reason === "budget_reached"
              ? "agent_budget_reached"
              : outcome.reason;
        return c.json(error(code, refusal.message), refusal.status);
      }
      return c.json({ pack: packBody(outcome.pack) }, outcome.repeated ? 200 : 201);
    } catch (problem) {
      if (problem instanceof CoreError) {
        const status =
          problem.code === "invalid_input" ? 400 : problem.code === "not_found" ? 404 : 403;
        return c.json(error(problem.code, problem.message, problem.field), status);
      }
      throw problem;
    }
  });

  /** Packs, newest first, a page at a time. */
  app.get("/", async (c) => {
    const limit = Number(c.req.query("limit") ?? "");
    try {
      const page = await listResearchPacks(createDb(c.env.DB), c.get("actor"), {
        limit: Number.isFinite(limit) && limit > 0 ? limit : undefined,
        cursor: c.req.query("cursor") ?? undefined,
      });
      return c.json({
        items: page.items.map((item) => ({ ...item, createdAt: item.createdAt.toISOString() })),
        nextCursor: page.nextCursor,
      });
    } catch (problem) {
      if (problem instanceof CoreError) {
        return c.json(error(problem.code, problem.message, problem.field), 400);
      }
      throw problem;
    }
  });

  /** The trash: packs deleted in the last 30 days, the most recent first, with the day each goes for good. */
  app.get("/trash", async (c) => {
    const limit = Number(c.req.query("limit") ?? "");
    try {
      const page = await listResearchTrash(createDb(c.env.DB), c.get("actor"), {
        limit: Number.isFinite(limit) && limit > 0 ? limit : undefined,
        cursor: c.req.query("cursor") ?? undefined,
      });
      return c.json({
        items: page.items.map((item) => ({
          id: item.id,
          question: item.question,
          summary: item.summary,
          createdAt: item.createdAt.toISOString(),
          deletedAt: item.deletedAt.toISOString(),
          purgeAt: item.purgeAt.toISOString(),
        })),
        nextCursor: page.nextCursor,
      });
    } catch (problem) {
      if (problem instanceof CoreError) {
        return c.json(error(problem.code, problem.message, problem.field), 400);
      }
      throw problem;
    }
  });

  /** Takes a pack out of the trash. A person only. A pack that is not in the trash is 404. */
  app.post("/:id/restore", async (c) => {
    try {
      await restoreResearchPack(createDb(c.env.DB), c.get("actor"), c.req.param("id"));
      return c.json({ restored: true });
    } catch (problem) {
      if (problem instanceof CoreError && problem.code === "not_found") {
        return c.json(error("not_found", problem.message), 404);
      }
      if (problem instanceof CoreError) {
        return c.json(error(problem.code, problem.message, problem.field), 403);
      }
      throw problem;
    }
  });

  /** Removes every pack in the trash now. A person only, and it cannot be undone. Answers how many it removed and whether more are left. */
  app.post("/trash/empty", async (c) => {
    try {
      const result = await emptyResearchTrash(createDb(c.env.DB), c.get("actor"));
      return c.json(result);
    } catch (problem) {
      if (problem instanceof CoreError) {
        return c.json(error(problem.code, problem.message, problem.field), 403);
      }
      throw problem;
    }
  });

  /** Deletes one pack in the trash for good. A person only, and it cannot be undone. Not in the trash is 404. */
  app.post("/:id/purge", async (c) => {
    try {
      await deleteResearchPackForGood(createDb(c.env.DB), c.get("actor"), c.req.param("id"));
      return c.json({ removed: true });
    } catch (problem) {
      if (problem instanceof CoreError && problem.code === "not_found") {
        return c.json(error("not_found", problem.message), 404);
      }
      if (problem instanceof CoreError) {
        return c.json(error(problem.code, problem.message, problem.field), 403);
      }
      throw problem;
    }
  });

  app.get("/:id", async (c) => {
    try {
      const pack = await getResearchPack(createDb(c.env.DB), c.get("actor"), c.req.param("id"));
      return c.json({ pack: packBody(pack) });
    } catch (problem) {
      if (problem instanceof CoreError && problem.code === "not_found") {
        return c.json(error("not_found", problem.message), 404);
      }
      throw problem;
    }
  });

  /** Moves a pack to the trash for 30 days. A person only: the guard turns a key away. */
  app.delete("/:id", async (c) => {
    try {
      await deleteResearchPack(createDb(c.env.DB), c.get("actor"), c.req.param("id"));
      return c.body(null, 204);
    } catch (problem) {
      if (problem instanceof CoreError && problem.code === "not_found") {
        return c.json(error("not_found", problem.message), 404);
      }
      if (problem instanceof CoreError) {
        return c.json(error(problem.code, problem.message, problem.field), 403);
      }
      throw problem;
    }
  });

  return app;
}
