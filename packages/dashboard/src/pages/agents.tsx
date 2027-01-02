import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
  CircleCheck,
  CirclePause,
  Clock,
  OctagonAlert,
  Pause,
  Play,
  Sparkles,
  TriangleAlert,
} from "lucide-react";
import { type FormEvent, useEffect, useState } from "react";
import {
  AGENT_INFO,
  type AgentName,
  type AgentState,
  type AgentsChange,
  type AgentsOverview,
  type AgentUsage,
  agentsApi,
  centsFromTyped,
  dollars,
  PLANNED_AGENTS,
  percentUsed,
  STATE_TEXT,
} from "../lib/agents";
import { ApiProblem } from "../lib/settings-api";

const FIELD =
  "h-9 w-28 rounded-md border border-control bg-raised px-2 text-base text-ink placeholder:text-placeholder md:text-[13px]";
const SECONDARY_BUTTON =
  "flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-control bg-raised px-3 text-[13px] font-medium text-ink hover:bg-hover disabled:opacity-50";
const MAIN_BUTTON =
  "flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md bg-accent px-3 text-[13px] font-medium text-on-accent hover:bg-accent-hover disabled:opacity-50";

function problemText(error: unknown): string {
  return error instanceof ApiProblem
    ? error.message
    : "Something went wrong. Reload the page and try again.";
}

function Problem({ children }: { children: React.ReactNode }) {
  return (
    <p
      role="alert"
      className="mt-2 rounded-md border border-danger-border bg-danger-tint px-2 py-1.5 text-xs text-danger-ink"
    >
      {children}
    </p>
  );
}

/** One icon and one word for each state, so colour is never the only sign. */
function StateChip({ state }: { state: AgentState }) {
  const Icon = {
    ok: CircleCheck,
    warning: TriangleAlert,
    budget_reached: OctagonAlert,
    paused: CirclePause,
  }[state];
  const tone =
    state === "budget_reached"
      ? "border-danger-border bg-danger-tint text-danger-ink"
      : state === "ok"
        ? "border-success-border bg-success-tint text-success-ink"
        : "border-control bg-element text-ink";
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium ${tone}`}
    >
      <Icon size={12} aria-hidden />
      {STATE_TEXT[state].label}
    </span>
  );
}

function Card({
  usage,
  allPaused,
  save,
  saving,
  problem,
}: {
  usage: AgentUsage;
  allPaused: boolean;
  save: (agent: AgentName, change: { paused?: boolean; monthlyCapCents?: number }) => void;
  saving: boolean;
  problem: unknown;
}) {
  const info = AGENT_INFO[usage.agent];
  const percent = percentUsed(usage.spentCents, usage.monthlyCapCents);
  const savedBudget = (usage.monthlyCapCents / 100).toFixed(2);
  const [typed, setTyped] = useState(savedBudget);
  // After a save (or a change from another tab), show what the site now holds.
  useEffect(() => setTyped(savedBudget), [savedBudget]);
  const cents = centsFromTyped(typed);
  const changed = cents !== null && cents !== usage.monthlyCapCents;
  const bad = typed.trim() !== "" && cents === null;
  const ownSwitchOn = usage.paused && !allPaused;

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!saving && changed && cents !== null) save(usage.agent, { monthlyCapCents: cents });
  }

  return (
    <section
      aria-labelledby={`agent-${usage.agent}`}
      className="rounded-lg border border-subtle border-l-4 border-l-agent-solid bg-raised p-4 shadow-1"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span
            className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-agent-solid text-on-agent"
            aria-hidden
          >
            <Sparkles size={14} />
          </span>
          <div>
            <h2 id={`agent-${usage.agent}`} className="text-base font-semibold">
              {info.label}
              <span className="ml-2 text-xs font-medium text-muted">Agent</span>
            </h2>
            <p className="mt-0.5 text-[13px] text-muted">{info.detail}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {info.page === "" ? (
            <span className="inline-flex items-center gap-1 rounded-full border border-control bg-element px-2 py-0.5 text-xs font-medium text-ink">
              <Clock size={12} aria-hidden />
              Coming soon
            </span>
          ) : null}
          <StateChip state={usage.state} />
        </div>
      </div>

      <p className="mt-3 text-xs text-muted">
        {STATE_TEXT[usage.state].detail}
        {info.page === "" ? " This agent is not built yet. You can set its budget now." : ""}
      </p>
      {info.page !== "" ? (
        <p className="mt-2 text-[13px]">
          <Link to={info.page} className="text-accent-ink underline">
            Open {info.label}
          </Link>
        </p>
      ) : null}

      <div className="mt-3">
        <div className="flex items-baseline justify-between gap-3 text-[13px]">
          <span>
            {dollars(usage.spentCents)} of {dollars(usage.monthlyCapCents)} used this month
          </span>
          <span className="text-xs text-muted">{percent}%</span>
        </div>
        <div
          role="progressbar"
          aria-label={`${info.label} budget used`}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
          className="mt-1 h-2 overflow-hidden rounded-full bg-element"
        >
          <div
            className={`h-full ${usage.state === "budget_reached" ? "bg-danger-border" : "bg-agent-solid"}`}
            style={{ width: `${percent}%` }}
          />
        </div>
      </div>

      <form onSubmit={submit} className="mt-3 flex flex-wrap items-end gap-3">
        <div>
          <label htmlFor={`budget-${usage.agent}`} className="mb-1 block text-xs font-medium">
            Monthly budget in US dollars
          </label>
          <input
            id={`budget-${usage.agent}`}
            value={typed}
            inputMode="decimal"
            aria-invalid={bad}
            aria-describedby={`budget-help-${usage.agent}`}
            onChange={(event) => setTyped(event.target.value)}
            className={FIELD}
          />
        </div>
        <button type="submit" disabled={saving || !changed} className={SECONDARY_BUTTON}>
          Save budget
        </button>
        <button
          type="button"
          disabled={saving || allPaused}
          onClick={() => save(usage.agent, { paused: !ownSwitchOn })}
          className={SECONDARY_BUTTON}
        >
          {ownSwitchOn ? <Play size={14} aria-hidden /> : <Pause size={14} aria-hidden />}
          {ownSwitchOn ? `Turn on ${info.label}` : `Pause ${info.label}`}
        </button>
      </form>
      <p
        id={`budget-help-${usage.agent}`}
        className={`mt-1 text-xs ${bad ? "text-danger-ink" : "text-muted"}`}
      >
        {bad
          ? "Type an amount from 0 to 1000, for example 5 or 7.50."
          : "The agent stops at this amount. At 0 it cannot run. A new month starts on the 1st."}
      </p>
      {allPaused ? (
        <p className="mt-1 text-xs text-muted">All agents are paused, so this switch is locked.</p>
      ) : null}
      {problem ? <Problem>{problemText(problem)}</Problem> : null}
    </section>
  );
}

/** Agents. Spend, budget and pause switches. No agent runs yet (D-111). */
export function Agents() {
  const client = useQueryClient();
  const overview = useQuery({ queryKey: ["agents"], queryFn: agentsApi.get });
  const [workingOn, setWorkingOn] = useState<AgentName | "all" | null>(null);
  const change = useMutation({
    mutationFn: (input: AgentsChange) => agentsApi.change(input),
    onSuccess: (next: AgentsOverview) => client.setQueryData(["agents"], next),
  });

  function saveAgent(agent: AgentName, one: { paused?: boolean; monthlyCapCents?: number }) {
    setWorkingOn(agent);
    change.mutate({ agents: { [agent]: one } });
  }

  function setAllPaused(allPaused: boolean) {
    setWorkingOn("all");
    change.mutate({ allPaused });
  }

  const allPaused = overview.data?.allPaused === true;

  return (
    <div className="px-(--page-pad-x) py-(--page-pad-y)">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl leading-8 font-semibold tracking-[-0.01em]">Agents</h1>
          <p className="mt-1 max-w-xl text-[13px] text-muted">
            Agents never publish, send or delete on their own. They make drafts, and you decide.{" "}
            <Link to="/agents/activity" className="text-accent-ink underline">
              Open the activity log
            </Link>
          </p>
        </div>
        {overview.isSuccess ? (
          allPaused ? (
            <button
              type="button"
              disabled={change.isPending}
              onClick={() => setAllPaused(false)}
              className={MAIN_BUTTON}
            >
              <Play size={14} aria-hidden />
              Turn all agents back on
            </button>
          ) : (
            <button
              type="button"
              disabled={change.isPending}
              onClick={() => setAllPaused(true)}
              className={SECONDARY_BUTTON}
            >
              <Pause size={14} aria-hidden />
              Pause all agents
            </button>
          )
        ) : null}
      </div>

      {change.isError && workingOn === "all" ? (
        <Problem>{problemText(change.error)}</Problem>
      ) : null}

      {allPaused ? (
        <p
          role="status"
          className="mt-4 flex items-center gap-2 rounded-md border border-control bg-element px-3 py-2 text-[13px]"
        >
          <CirclePause size={14} aria-hidden />
          All agents are paused. None of them can run until you turn them back on.
        </p>
      ) : null}

      {overview.isPending ? (
        <p className="mt-4 text-[13px] text-muted">Loading the agents…</p>
      ) : null}
      {overview.isError ? (
        <Problem>
          {problemText(overview.error)}{" "}
          <button type="button" onClick={() => overview.refetch()} className="underline">
            Try again
          </button>
        </Problem>
      ) : null}

      {overview.isSuccess ? (
        <div className="mt-4 grid grid-cols-1 gap-4">
          {overview.data.agents.map((usage) => (
            <Card
              key={usage.agent}
              usage={usage}
              allPaused={allPaused}
              save={saveAgent}
              saving={change.isPending}
              problem={change.isError && workingOn === usage.agent ? change.error : null}
            />
          ))}
        </div>
      ) : null}

      <section className="mt-6" aria-labelledby="planned-agents">
        <h2 id="planned-agents" className="text-[13px] font-medium text-muted">
          Planned later
        </h2>
        <ul className="mt-2 flex flex-wrap gap-2">
          {PLANNED_AGENTS.map((name) => (
            <li
              key={name}
              className="rounded-full border border-subtle px-2.5 py-1 text-xs text-muted"
            >
              {name}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
