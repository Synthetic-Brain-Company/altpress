import { AGENT_NAMES, agentRuns, and, type Db, eq, gte, lt, settings, sql } from "@altpress/db";
import { activityInsert } from "./activity";
import { CoreError } from "./errors";
import { type Actor, assertAllowed } from "./permissions";
import { readSettingForServer } from "./settings";

export { AGENT_NAMES };
export type AgentName = (typeof AGENT_NAMES)[number];

/** The setting that holds the pause switches and the monthly caps (D-111). */
const CONTROLS_KEY = "agents.controls";

/** 5 US dollars, in cents. The owner changes it in settings. */
export const DEFAULT_MONTHLY_CAP_CENTS = 500;
/** The most a cap can be: 1,000 US dollars. It stops a typo from removing the limit. */
export const MAX_MONTHLY_CAP_CENTS = 100_000;
/** From this share of the cap, the owner is warned. */
export const WARN_AT_PERCENT = 80;

/** Money is counted in millionths of a US dollar, so a cheap run is never rounded to zero. */
const MICROS_PER_CENT = 10_000;

export interface AgentControl {
  paused: boolean;
  monthlyCapCents: number;
}

export interface AgentControls {
  /** The kill switch: stops every agent. */
  allPaused: boolean;
  agents: Record<AgentName, AgentControl>;
}

export interface AgentControlsChange {
  allPaused?: boolean;
  agents?: Partial<Record<AgentName, Partial<AgentControl>>>;
}

function defaults(): AgentControls {
  return {
    allPaused: false,
    agents: Object.fromEntries(
      AGENT_NAMES.map((name) => [
        name,
        { paused: false, monthlyCapCents: DEFAULT_MONTHLY_CAP_CENTS },
      ]),
    ) as Record<AgentName, AgentControl>,
  };
}

function isCap(value: unknown): value is number {
  return (
    Number.isInteger(value) && (value as number) >= 0 && (value as number) <= MAX_MONTHLY_CAP_CENTS
  );
}

/** Reads what was saved. Anything missing or damaged falls back to the safe default. */
function parseControls(saved: unknown): AgentControls {
  const controls = defaults();
  if (typeof saved !== "object" || saved === null) return controls;
  const raw = saved as { allPaused?: unknown; agents?: Record<string, Record<string, unknown>> };
  controls.allPaused = raw.allPaused === true;
  for (const name of AGENT_NAMES) {
    const one = raw.agents?.[name];
    if (!one) continue;
    controls.agents[name] = {
      paused: one.paused === true,
      monthlyCapCents: isCap(one.monthlyCapCents) ? one.monthlyCapCents : DEFAULT_MONTHLY_CAP_CENTS,
    };
  }
  return controls;
}

/** For server code that starts a run. A request never reads settings through this. */
async function readControls(db: Db): Promise<AgentControls> {
  return parseControls(await readSettingForServer(db, CONTROLS_KEY));
}

/**
 * Owner only. Changes the pause switches and the caps. Only the fields sent change. The activity
 * entry says what changed (which agent, paused or not, the new cap), as these are not secret.
 */
export async function saveAgentControls(
  db: Db,
  actor: Actor,
  change: AgentControlsChange,
): Promise<AgentControls> {
  assertAllowed(actor, "settings.manage");
  const next = await readControls(db);
  const said: Record<string, unknown> = {};

  if (change.allPaused !== undefined) {
    next.allPaused = change.allPaused;
    said.allPaused = change.allPaused;
  }
  for (const [name, one] of Object.entries(change.agents ?? {})) {
    if (!(AGENT_NAMES as readonly string[]).includes(name)) {
      throw new CoreError("invalid_input", "This is not the name of an agent.", `agents.${name}`);
    }
    const agent = name as AgentName;
    if (one?.monthlyCapCents !== undefined && !isCap(one.monthlyCapCents)) {
      throw new CoreError(
        "invalid_input",
        `The monthly cap is a whole number of cents, from 0 to ${MAX_MONTHLY_CAP_CENTS}.`,
        `agents.${name}.monthlyCapCents`,
      );
    }
    if (one?.paused !== undefined) next.agents[agent].paused = one.paused;
    if (one?.monthlyCapCents !== undefined)
      next.agents[agent].monthlyCapCents = one.monthlyCapCents;
    said[name] = one;
  }

  const json = JSON.stringify(next);
  await db.batch([
    db
      .insert(settings)
      .values({ key: CONTROLS_KEY, value: json })
      .onConflictDoUpdate({ target: settings.key, set: { value: json, updatedAt: new Date() } }),
    activityInsert(db, actor, {
      action: "agents.controls_changed",
      targetType: "setting",
      targetId: CONTROLS_KEY,
      details: { change: said },
    }),
  ]);
  return next;
}

/** The first moment of the month (UTC) that `now` falls in, and of the next month. */
function monthRange(now: Date): { from: Date; to: Date } {
  const from = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const to = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
  return { from, to };
}

async function monthSpendMicros(db: Db, agent: AgentName, now: Date): Promise<number> {
  const { from, to } = monthRange(now);
  const [row] = await db
    .select({ total: sql<number>`coalesce(sum(${agentRuns.costMicros}), 0)` })
    .from(agentRuns)
    .where(
      and(eq(agentRuns.agent, agent), gte(agentRuns.createdAt, from), lt(agentRuns.createdAt, to)),
    );
  return Number(row?.total ?? 0);
}

export type AgentState = "ok" | "warning" | "budget_reached" | "paused";

export interface AgentUsage {
  agent: AgentName;
  paused: boolean;
  monthlyCapCents: number;
  /** What the runs of this month cost, in cents. Fractions of a cent are kept. */
  spentCents: number;
  state: AgentState;
}

function stateOf(controls: AgentControls, agent: AgentName, spentMicros: number): AgentState {
  const one = controls.agents[agent];
  if (controls.allPaused || one.paused) return "paused";
  const capMicros = one.monthlyCapCents * MICROS_PER_CENT;
  if (spentMicros >= capMicros) return "budget_reached";
  if (spentMicros * 100 >= capMicros * WARN_AT_PERCENT) return "warning";
  return "ok";
}

/** Owner only. What each agent spent this month, against its cap. */
export async function getAgentUsage(
  db: Db,
  actor: Actor,
  now: Date = new Date(),
): Promise<{ allPaused: boolean; agents: AgentUsage[] }> {
  assertAllowed(actor, "settings.manage");
  const controls = await readControls(db);
  const agents: AgentUsage[] = [];
  for (const agent of AGENT_NAMES) {
    const spent = await monthSpendMicros(db, agent, now);
    agents.push({
      agent,
      paused: controls.allPaused || controls.agents[agent].paused,
      monthlyCapCents: controls.agents[agent].monthlyCapCents,
      spentCents: Math.round(spent / 100) / 100,
      state: stateOf(controls, agent, spent),
    });
  }
  return { allPaused: controls.allPaused, agents };
}

export type StartedRun =
  { ok: true; runId: string } | { ok: false; reason: "paused" | "budget_reached" };

/**
 * A person starts a run of an agent. It refuses when the kill switch or the agent's own switch is
 * on, and when this month's cost has reached the cap. Otherwise it opens a row in the run log.
 * Two runs that start at the same moment may both pass the cap check, so one run can cross the
 * line by its own cost. Each run has a token limit, which keeps that cost small.
 */
export async function startAgentRun(
  db: Db,
  actor: Actor,
  input: { agent: AgentName; model: string },
  now: Date = new Date(),
): Promise<StartedRun> {
  assertAllowed(actor, "agents.run");
  // Only a person starts a run (D-111). This also tells the compiler that `actor` has an `id`.
  if (actor.type !== "user")
    throw new CoreError("not_allowed", "Only a person can start an agent.");
  const controls = await readControls(db);
  const state = stateOf(controls, input.agent, await monthSpendMicros(db, input.agent, now));
  if (state === "paused") return { ok: false, reason: "paused" };
  if (state === "budget_reached") return { ok: false, reason: "budget_reached" };

  const [run] = await db.batch([
    db
      .insert(agentRuns)
      .values({
        agent: input.agent,
        model: input.model,
        startedByType: "user",
        startedById: actor.id,
        createdAt: now,
      })
      .returning({ id: agentRuns.id }),
    activityInsert(db, actor, {
      action: "agents.run_started",
      targetType: "agent",
      targetId: input.agent,
      details: { model: input.model },
    }),
  ]);
  const runId = run[0]?.id;
  if (!runId) throw new CoreError("conflict", "The run could not be saved.");
  return { ok: true, runId };
}

/** Closes a run that worked, with what it used. The cost is counted from now on. */
export async function finishAgentRun(
  db: Db,
  runId: string,
  used: { tokensIn: number; tokensOut: number; costMicros: number },
): Promise<void> {
  await db
    .update(agentRuns)
    .set({ status: "done", ...used, endedAt: new Date() })
    .where(eq(agentRuns.id, runId));
}

/**
 * Closes a run that failed. Tokens and cost are kept when the model answered but we could not
 * read the answer, because Cloudflare billed that call.
 */
export async function failAgentRun(
  db: Db,
  runId: string,
  errorCode: string,
  used: { tokensIn: number; tokensOut: number; costMicros: number } = {
    tokensIn: 0,
    tokensOut: 0,
    costMicros: 0,
  },
): Promise<void> {
  await db
    .update(agentRuns)
    .set({ status: "failed", errorCode, ...used, endedAt: new Date() })
    .where(eq(agentRuns.id, runId));
}
