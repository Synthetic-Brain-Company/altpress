import {
  type Actor,
  type AgentName,
  failAgentRun,
  finishAgentRun,
  startAgentRun,
} from "@altpress/core";
import type { Db } from "@altpress/db";
import {
  costMicros,
  MODEL_PRICES,
  ModelError,
  type ModelInput,
  type ModelProvider,
} from "./models";

export type ModelRun =
  | { ok: true; text: string; runId: string; costMicros: number }
  | { ok: false; reason: "paused" | "budget_reached" | "model_failed" | "model_bad_reply" };

/**
 * Runs one model call for an agent. Before: the kill switch, the agent's own switch and the
 * monthly cap are checked (`startAgentRun`), and the run is written to the log. After: the tokens
 * and the cost are written, also when the call failed. The model sees only `input`. Nothing here
 * can publish, send or delete, and no key is passed.
 */
export async function runModel(
  db: Db,
  actor: Actor,
  agent: AgentName,
  provider: ModelProvider,
  input: ModelInput,
): Promise<ModelRun> {
  // A model with no price would count as free, so it never runs.
  if (!MODEL_PRICES[provider.model]) throw new ModelError("model_unpriced");

  const started = await startAgentRun(db, actor, { agent, model: provider.model });
  if (!started.ok) return started;

  try {
    const reply = await provider.generate(input);
    const cost = costMicros(provider.model, reply.tokensIn, reply.tokensOut);
    await finishAgentRun(db, started.runId, {
      tokensIn: reply.tokensIn,
      tokensOut: reply.tokensOut,
      costMicros: cost,
    });
    return { ok: true, text: reply.text, runId: started.runId, costMicros: cost };
  } catch (problem) {
    const code = problem instanceof ModelError ? problem.code : "model_failed";
    await failAgentRun(db, started.runId, code);
    return { ok: false, reason: code === "model_bad_reply" ? "model_bad_reply" : "model_failed" };
  }
}
