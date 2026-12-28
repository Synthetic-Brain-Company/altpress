import { env } from "cloudflare:test";
import { ModelError, type ModelInput, type ModelProvider, runModel } from "@altpress/agents";
import { type Actor, getAgentUsage, saveAgentControls } from "@altpress/core";
import { agentRuns, createDb } from "@altpress/db";
import { beforeEach, describe, expect, it } from "vitest";
import { resetDatabase } from "./migrate";

const db = () => createDb(env.DB);
const owner: Actor = { type: "user", id: "usr_00000000000000000000000a", role: "owner" };
const MODEL = "@cf/openai/gpt-oss-20b";
const input: ModelInput = { system: "You help.", prompt: "A secret question.", maxTokens: 50 };

beforeEach(resetDatabase);

/** A model that records every call and answers with what the test gives it. */
function fakeModel(answer: () => Promise<{ text: string; tokensIn: number; tokensOut: number }>) {
  const calls: ModelInput[] = [];
  const provider: ModelProvider = {
    model: MODEL,
    async generate(sent) {
      calls.push(sent);
      return answer();
    },
  };
  return { provider, calls };
}
const works = (tokensIn = 1_000, tokensOut = 2_000) =>
  fakeModel(async () => ({ text: "An answer.", tokensIn, tokensOut }));

describe("runModel", () => {
  it("gives the text back, and writes the tokens and the cost to the run log", async () => {
    const { provider, calls } = works(1_000_000, 1_000_000);
    const result = await runModel(db(), owner, "research", provider, input);
    // 0.20 dollars in plus 0.30 dollars out.
    expect(result).toMatchObject({ ok: true, text: "An answer.", costMicros: 500_000 });
    expect(calls).toEqual([input]);
    const [row] = await db().select().from(agentRuns);
    expect(row).toMatchObject({
      agent: "research",
      status: "done",
      model: MODEL,
      tokensIn: 1_000_000,
      tokensOut: 1_000_000,
      costMicros: 500_000,
      errorCode: null,
    });
    expect(row?.endedAt).toBeInstanceOf(Date);
  });

  it("keeps neither the prompt nor the answer in the run log", async () => {
    await runModel(db(), owner, "research", works().provider, input);
    const dump = JSON.stringify(await db().select().from(agentRuns));
    expect(dump).not.toContain("secret question");
    expect(dump).not.toContain("An answer");
    const activity = JSON.stringify(
      (await env.DB.prepare("select * from activity_entries").all()).results,
    );
    expect(activity).not.toContain("secret question");
    expect(activity).not.toContain("An answer");
  });

  it("does not call the model while the kill switch is on", async () => {
    await saveAgentControls(db(), owner, { allPaused: true });
    const { provider, calls } = works();
    expect(await runModel(db(), owner, "research", provider, input)).toEqual({
      ok: false,
      reason: "paused",
    });
    expect(calls).toHaveLength(0);
    expect(await db().select().from(agentRuns)).toHaveLength(0);
  });

  it("does not call the model while that agent is paused", async () => {
    await saveAgentControls(db(), owner, { agents: { research: { paused: true } } });
    const { provider, calls } = works();
    expect((await runModel(db(), owner, "research", provider, input)).ok).toBe(false);
    expect(calls).toHaveLength(0);
    // The other agent is not affected.
    expect((await runModel(db(), owner, "newsletter", provider, input)).ok).toBe(true);
  });

  it("stops at the cap: each run counts, and the run that crosses the line is the last", async () => {
    // A cap of 1 cent is 10,000 millionths. One run of 600,000 tokens out costs 0.18 dollars: too much.
    // So use small runs: 20,000 tokens in at 0.20 dollars per million is 4,000 millionths.
    await saveAgentControls(db(), owner, { agents: { research: { monthlyCapCents: 1 } } });
    const { provider, calls } = works(20_000, 0);
    const results = [];
    for (let i = 0; i < 5; i++)
      results.push(await runModel(db(), owner, "research", provider, input));
    // 4,000 + 4,000 = 8,000 (under 10,000), the third run starts and ends at 12,000, the fourth is refused.
    expect(results.map((r) => (r.ok ? "ok" : r.reason))).toEqual([
      "ok",
      "ok",
      "ok",
      "budget_reached",
      "budget_reached",
    ]);
    expect(calls).toHaveLength(3);
    const usage = await getAgentUsage(db(), owner);
    expect(usage.agents[0]).toMatchObject({ state: "budget_reached", spentCents: 1.2 });
  });

  it("when the model fails, closes the run as failed and says why, without its text", async () => {
    const { provider } = fakeModel(async () => {
      throw new Error("the prompt A secret question and a@example.com");
    });
    const result = await runModel(db(), owner, "research", provider, input);
    expect(result).toEqual({ ok: false, reason: "model_failed" });
    const [row] = await db().select().from(agentRuns);
    expect(row).toMatchObject({ status: "failed", errorCode: "model_failed", costMicros: 0 });
    expect(JSON.stringify(row)).not.toContain("example.com");
  });

  it("when the model's answer cannot be read, closes the run as failed with that reason", async () => {
    const { provider } = fakeModel(async () => {
      throw new ModelError("model_bad_reply");
    });
    expect(await runModel(db(), owner, "research", provider, input)).toEqual({
      ok: false,
      reason: "model_bad_reply",
    });
    const [row] = await db().select().from(agentRuns);
    expect(row).toMatchObject({ status: "failed", errorCode: "model_bad_reply" });
  });

  it("does not run a model that has no price, and leaves no row", async () => {
    const provider: ModelProvider = {
      model: "@cf/made-up/free-model",
      generate: async () => ({ text: "x", tokensIn: 1, tokensOut: 1 }),
    };
    await expect(runModel(db(), owner, "research", provider, input)).rejects.toMatchObject({
      code: "model_unpriced",
    });
    expect(await db().select().from(agentRuns)).toHaveLength(0);
  });

  it("is refused for a key and for an author, and the model is not called", async () => {
    const { provider, calls } = works();
    for (const actor of [
      { type: "agent_key", id: "key_k", scopes: ["posts:read", "drafts:write"] } as Actor,
      { type: "user", id: "usr_a", role: "author" } as Actor,
    ]) {
      await expect(runModel(db(), actor, "research", provider, input)).rejects.toMatchObject({
        code: "not_allowed",
      });
    }
    expect(calls).toHaveLength(0);
    expect(await db().select().from(agentRuns)).toHaveLength(0);
  });
});
