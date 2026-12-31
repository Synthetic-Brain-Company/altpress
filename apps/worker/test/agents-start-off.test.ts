import { env } from "cloudflare:test";
import { type Actor, getAgentUsage, saveAgentControls, startAgentRun } from "@altpress/core";
import { createDb } from "@altpress/db";
import { beforeEach, describe, expect, it } from "vitest";
// The value setup saves on a new site (D-148). The file has no imports, so the Workers pool can read it.
import { AGENTS_START_OFF } from "../../../packages/create-altpress/src/agents-start-off";
import { resetDatabase } from "./migrate";

const db = () => createDb(env.DB);
const OWNER: Actor = { type: "user", id: "usr_00000000000000000000000a", role: "owner" };
const MODEL = "@cf/openai/gpt-oss-20b";

async function saveLikeSetup() {
  await env.DB.prepare("INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)")
    .bind("agents.controls", AGENTS_START_OFF, Date.now())
    .run();
}

beforeEach(async () => {
  await resetDatabase();
});

describe("a new site, as setup leaves it", () => {
  it("shows both helper agents as paused, with the usual 5 dollar cap", async () => {
    await saveLikeSetup();
    const usage = await getAgentUsage(db(), OWNER);
    expect(usage.allPaused).toBe(false);
    expect(
      usage.agents.map((one) => [one.agent, one.paused, one.state, one.monthlyCapCents]),
    ).toEqual([
      ["research", true, "paused", 500],
      ["newsletter", true, "paused", 500],
    ]);
  });

  it("does not let either agent run until the owner turns it on", async () => {
    await saveLikeSetup();
    for (const agent of ["research", "newsletter"] as const) {
      expect(await startAgentRun(db(), OWNER, { agent, model: MODEL })).toEqual({
        ok: false,
        reason: "paused",
      });
    }
  });

  it("lets the owner turn one agent on and leaves the other off", async () => {
    await saveLikeSetup();
    await saveAgentControls(db(), OWNER, { agents: { research: { paused: false } } });
    expect((await startAgentRun(db(), OWNER, { agent: "research", model: MODEL })).ok).toBe(true);
    expect(await startAgentRun(db(), OWNER, { agent: "newsletter", model: MODEL })).toEqual({
      ok: false,
      reason: "paused",
    });
  });
});
