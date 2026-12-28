import { env } from "cloudflare:test";
import {
  type Actor,
  DEFAULT_MONTHLY_CAP_CENTS,
  failAgentRun,
  finishAgentRun,
  getAgentUsage,
  saveAgentControls,
  startAgentRun,
} from "@altpress/core";
import { activityEntries, agentRuns, createDb, eq } from "@altpress/db";
import { beforeEach, describe, expect, it } from "vitest";
import { resetDatabase } from "./migrate";

const db = () => createDb(env.DB);
const owner: Actor = { type: "user", id: "usr_00000000000000000000000a", role: "owner" };
const editor: Actor = { type: "user", id: "usr_00000000000000000000000b", role: "editor" };
const MODEL = "@cf/openai/gpt-oss-20b";
const CENT = 10_000;

beforeEach(resetDatabase);

/** Puts a finished run in the log, as if an agent had already spent this much. */
async function spend(agent: "research" | "newsletter", cents: number, at: Date = new Date()) {
  await db()
    .insert(agentRuns)
    .values({
      agent,
      status: "done",
      model: MODEL,
      startedByType: "user",
      startedById: owner.type === "user" ? owner.id : "",
      costMicros: cents * CENT,
      createdAt: at,
    });
}

const usageOf = async (agent: "research" | "newsletter", now?: Date) =>
  (await getAgentUsage(db(), owner, now)).agents.find((a) => a.agent === agent);

describe("the controls", () => {
  it("start with every agent on and a 5 dollar cap", async () => {
    const usage = await getAgentUsage(db(), owner);
    expect(usage.allPaused).toBe(false);
    expect(usage.agents.map((a) => a.agent)).toEqual(["research", "newsletter"]);
    for (const agent of usage.agents) {
      expect(agent).toEqual({
        agent: agent.agent,
        paused: false,
        monthlyCapCents: DEFAULT_MONTHLY_CAP_CENTS,
        spentCents: 0,
        state: "ok",
      });
    }
    expect(DEFAULT_MONTHLY_CAP_CENTS).toBe(500);
  });

  it("change only the fields that are sent", async () => {
    await saveAgentControls(db(), owner, { agents: { research: { monthlyCapCents: 1200 } } });
    await saveAgentControls(db(), owner, { agents: { newsletter: { paused: true } } });
    const usage = await getAgentUsage(db(), owner);
    const [research, newsletter] = usage.agents;
    expect(research).toMatchObject({ monthlyCapCents: 1200, paused: false });
    expect(newsletter).toMatchObject({ monthlyCapCents: 500, paused: true, state: "paused" });
  });

  it("the kill switch pauses every agent, and turning it off brings them back", async () => {
    await saveAgentControls(db(), owner, { allPaused: true });
    let usage = await getAgentUsage(db(), owner);
    expect(usage.allPaused).toBe(true);
    expect(usage.agents.map((a) => a.state)).toEqual(["paused", "paused"]);
    await saveAgentControls(db(), owner, { allPaused: false });
    usage = await getAgentUsage(db(), owner);
    expect(usage.agents.map((a) => a.state)).toEqual(["ok", "ok"]);
  });

  it("refuse a cap that is not a whole number from 0 to 100000", async () => {
    for (const monthlyCapCents of [-1, 1.5, 100_001, Number.NaN, Number.POSITIVE_INFINITY]) {
      const caught = await saveAgentControls(db(), owner, {
        agents: { research: { monthlyCapCents } },
      }).catch((problem: unknown) => problem);
      expect(caught, String(monthlyCapCents)).toMatchObject({
        code: "invalid_input",
        field: "agents.research.monthlyCapCents",
      });
    }
    expect((await usageOf("research"))?.monthlyCapCents).toBe(500);
  });

  it("accept the smallest and the largest cap", async () => {
    await saveAgentControls(db(), owner, { agents: { research: { monthlyCapCents: 0 } } });
    expect((await usageOf("research"))?.monthlyCapCents).toBe(0);
    await saveAgentControls(db(), owner, { agents: { research: { monthlyCapCents: 100_000 } } });
    expect((await usageOf("research"))?.monthlyCapCents).toBe(100_000);
  });

  it("refuse the name of an agent that does not exist", async () => {
    const caught = await saveAgentControls(db(), owner, {
      // biome-ignore lint/suspicious/noExplicitAny: the test sends a name the type does not allow.
      agents: { sales: { paused: true } } as any,
    }).catch((problem: unknown) => problem);
    expect(caught).toMatchObject({ code: "invalid_input", field: "agents.sales" });
  });

  it("can be saved by the owner only", async () => {
    for (const actor of [editor, { type: "system" } as Actor]) {
      const caught = await saveAgentControls(db(), actor, { allPaused: true }).catch(
        (problem: unknown) => problem,
      );
      expect(caught).toMatchObject({ code: "not_allowed" });
    }
    expect((await getAgentUsage(db(), owner)).allPaused).toBe(false);
    await expect(getAgentUsage(db(), editor)).rejects.toMatchObject({ code: "not_allowed" });
  });

  it("fall back to the default when the saved value is damaged", async () => {
    await env.DB.prepare("insert into settings (key, value, updated_at) values (?, ?, 0)")
      .bind(
        "agents.controls",
        JSON.stringify({
          allPaused: "yes",
          agents: { research: { paused: 1, monthlyCapCents: -5 }, newsletter: "x" },
        }),
      )
      .run();
    const usage = await getAgentUsage(db(), owner);
    expect(usage.allPaused).toBe(false);
    expect(usage.agents[0]).toMatchObject({ paused: false, monthlyCapCents: 500 });
    expect(usage.agents[1]).toMatchObject({ paused: false, monthlyCapCents: 500 });
  });

  it("write an activity entry that says what changed", async () => {
    await saveAgentControls(db(), owner, {
      allPaused: true,
      agents: { research: { monthlyCapCents: 900 } },
    });
    const [entry] = await db()
      .select()
      .from(activityEntries)
      .where(eq(activityEntries.action, "agents.controls_changed"));
    expect(entry).toMatchObject({ actorType: "user", targetType: "setting" });
    expect(JSON.parse(entry?.details ?? "{}")).toEqual({
      change: { allPaused: true, research: { monthlyCapCents: 900 } },
    });
  });
});

describe("the monthly cap", () => {
  it("counts only this agent and only this month", async () => {
    const now = new Date(Date.UTC(2026, 11, 15, 12));
    await spend("research", 100, now);
    await spend("newsletter", 300, now);
    await spend("research", 400, new Date(Date.UTC(2026, 10, 30, 23, 59)));
    await spend("research", 400, new Date(Date.UTC(2027, 0, 1, 0, 0)));
    expect((await usageOf("research", now))?.spentCents).toBe(100);
    expect((await usageOf("newsletter", now))?.spentCents).toBe(300);
  });

  it("starts again on the first of the next month", async () => {
    await spend("research", 500, new Date(Date.UTC(2026, 11, 20)));
    expect((await usageOf("research", new Date(Date.UTC(2026, 11, 31, 23, 59))))?.state).toBe(
      "budget_reached",
    );
    expect((await usageOf("research", new Date(Date.UTC(2027, 0, 1))))?.state).toBe("ok");
  });

  it("warns at 80 percent and stops at 100 percent", async () => {
    await spend("research", 399);
    expect((await usageOf("research"))?.state).toBe("ok");
    await spend("research", 1);
    expect((await usageOf("research"))?.state).toBe("warning");
    await spend("research", 100);
    expect((await usageOf("research"))?.state).toBe("budget_reached");
  });

  it("keeps a fraction of a cent", async () => {
    await db().insert(agentRuns).values({
      agent: "research",
      status: "done",
      model: MODEL,
      startedByType: "user",
      startedById: "usr_x",
      costMicros: 1_234,
    });
    expect((await usageOf("research"))?.spentCents).toBe(0.12);
  });

  it("with a cap of 0, nothing can run", async () => {
    await saveAgentControls(db(), owner, { agents: { research: { monthlyCapCents: 0 } } });
    expect(await startAgentRun(db(), owner, { agent: "research", model: MODEL })).toEqual({
      ok: false,
      reason: "budget_reached",
    });
  });
});

describe("starting a run", () => {
  it("opens a row in the run log and writes an activity entry", async () => {
    const started = await startAgentRun(db(), owner, { agent: "research", model: MODEL });
    expect(started.ok).toBe(true);
    const runId = started.ok ? started.runId : "";
    expect(runId).toMatch(/^run_[0-9A-Za-z]{24}$/);
    const [row] = await db().select().from(agentRuns).where(eq(agentRuns.id, runId));
    expect(row).toMatchObject({
      agent: "research",
      status: "running",
      model: MODEL,
      startedByType: "user",
      startedById: "usr_00000000000000000000000a",
      tokensIn: 0,
      tokensOut: 0,
      costMicros: 0,
      errorCode: null,
      endedAt: null,
    });
    const [entry] = await db()
      .select()
      .from(activityEntries)
      .where(eq(activityEntries.action, "agents.run_started"));
    expect(entry).toMatchObject({ targetType: "agent", targetId: "research" });
  });

  it("is allowed for an editor", async () => {
    expect((await startAgentRun(db(), editor, { agent: "newsletter", model: MODEL })).ok).toBe(
      true,
    );
  });

  it("is refused for an author, a reader, a key and the system, and leaves no row", async () => {
    const actors: Actor[] = [
      { type: "user", id: "usr_a", role: "author" },
      { type: "user", id: "usr_r", role: "reader" },
      { type: "agent_key", id: "key_k", scopes: ["posts:read", "drafts:write", "publish:request"] },
      { type: "system" },
    ];
    for (const actor of actors) {
      const caught = await startAgentRun(db(), actor, { agent: "research", model: MODEL }).catch(
        (problem: unknown) => problem,
      );
      expect(caught, actor.type).toMatchObject({ code: "not_allowed" });
    }
    expect(await db().select().from(agentRuns)).toHaveLength(0);
  });

  it("is refused while the kill switch is on, and leaves no row", async () => {
    await saveAgentControls(db(), owner, { allPaused: true });
    expect(await startAgentRun(db(), owner, { agent: "research", model: MODEL })).toEqual({
      ok: false,
      reason: "paused",
    });
    expect(await db().select().from(agentRuns)).toHaveLength(0);
  });

  it("is refused while that agent is paused, but the other agent still runs", async () => {
    await saveAgentControls(db(), owner, { agents: { research: { paused: true } } });
    expect((await startAgentRun(db(), owner, { agent: "research", model: MODEL })).ok).toBe(false);
    expect((await startAgentRun(db(), owner, { agent: "newsletter", model: MODEL })).ok).toBe(true);
  });

  it("is refused when the cap is reached, for that agent only", async () => {
    await spend("research", 500);
    expect(await startAgentRun(db(), owner, { agent: "research", model: MODEL })).toEqual({
      ok: false,
      reason: "budget_reached",
    });
    expect((await startAgentRun(db(), owner, { agent: "newsletter", model: MODEL })).ok).toBe(true);
  });

  it("says paused before it says budget reached", async () => {
    await spend("research", 500);
    await saveAgentControls(db(), owner, { agents: { research: { paused: true } } });
    expect(await startAgentRun(db(), owner, { agent: "research", model: MODEL })).toEqual({
      ok: false,
      reason: "paused",
    });
  });

  it("raising the cap lets it run again", async () => {
    await spend("research", 500);
    await saveAgentControls(db(), owner, { agents: { research: { monthlyCapCents: 600 } } });
    expect((await startAgentRun(db(), owner, { agent: "research", model: MODEL })).ok).toBe(true);
  });
});

describe("closing a run", () => {
  async function open() {
    const started = await startAgentRun(db(), owner, { agent: "research", model: MODEL });
    if (!started.ok) throw new Error("run did not start");
    return started.runId;
  }
  const rowOf = async (id: string) =>
    (await db().select().from(agentRuns).where(eq(agentRuns.id, id)))[0];

  it("finishing keeps the tokens and the cost", async () => {
    const id = await open();
    await finishAgentRun(db(), id, { tokensIn: 100, tokensOut: 50, costMicros: 35 });
    const row = await rowOf(id);
    expect(row).toMatchObject({ status: "done", tokensIn: 100, tokensOut: 50, costMicros: 35 });
    expect(row?.endedAt).toBeInstanceOf(Date);
  });

  it("failing keeps a stable code, and zero cost unless a cost is given", async () => {
    const one = await open();
    await failAgentRun(db(), one, "model_failed");
    expect(await rowOf(one)).toMatchObject({
      status: "failed",
      errorCode: "model_failed",
      costMicros: 0,
    });
    const two = await open();
    await failAgentRun(db(), two, "model_bad_reply", { tokensIn: 9, tokensOut: 8, costMicros: 7 });
    expect(await rowOf(two)).toMatchObject({
      status: "failed",
      errorCode: "model_bad_reply",
      tokensIn: 9,
      tokensOut: 8,
      costMicros: 7,
    });
  });

  it("a finished run counts toward the cap", async () => {
    const id = await open();
    await finishAgentRun(db(), id, { tokensIn: 1, tokensOut: 1, costMicros: 500 * CENT });
    expect((await usageOf("research"))?.state).toBe("budget_reached");
  });
});
