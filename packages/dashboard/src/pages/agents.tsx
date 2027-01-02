import {
  Alert,
  Button,
  buttonClass,
  Card,
  CardHeader,
  Field,
  InlineError,
  Input,
  Page,
  PageHeader,
  Pill,
  SectionHeader,
  Skeleton,
  type Tone,
} from "@altpress/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
  CircleCheck,
  CirclePause,
  Clock,
  type LucideIcon,
  OctagonAlert,
  Pause,
  Play,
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

function problemText(error: unknown): string {
  return error instanceof ApiProblem
    ? error.message
    : "Something went wrong. Reload the page and try again.";
}

/** One icon and one word for each state, so colour is never the only sign. */
const STATES: Record<AgentState, { icon: LucideIcon; tone: Tone }> = {
  ok: { icon: CircleCheck, tone: "success" },
  warning: { icon: TriangleAlert, tone: "neutral" },
  budget_reached: { icon: OctagonAlert, tone: "danger" },
  paused: { icon: CirclePause, tone: "neutral" },
};

function AgentCard({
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
  const state = STATES[usage.state];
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
    <section aria-labelledby={`agent-${usage.agent}`}>
      <Card agent>
        <CardHeader
          id={`agent-${usage.agent}`}
          as="h2"
          title={`${info.label} Agent`}
          note={info.detail}
          action={
            <span className="flex items-center gap-2">
              {info.page === "" ? (
                <Pill tone="neutral" icon={Clock}>
                  Coming soon
                </Pill>
              ) : null}
              <Pill tone={state.tone} icon={state.icon}>
                {STATE_TEXT[usage.state].label}
              </Pill>
            </span>
          }
        />

        <p className="text-caption text-muted">
          {STATE_TEXT[usage.state].detail}
          {info.page === "" ? " This agent is not built yet. You can set its budget now." : ""}
        </p>
        {info.page !== "" ? (
          <p className="mt-3">
            <Link to={info.page} className={buttonClass({ size: "sm" })}>
              Open {info.label}
            </Link>
          </p>
        ) : null}

        <div className="mt-4">
          <div className="flex items-baseline justify-between gap-3 text-body-sm">
            <span>
              {dollars(usage.spentCents)} of {dollars(usage.monthlyCapCents)} used this month
            </span>
            <span className="text-caption text-muted">{percent}%</span>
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

        <form onSubmit={submit} className="mt-4 flex flex-wrap items-end gap-3">
          <div className="w-32">
            <Field label="Monthly budget in US dollars" htmlFor={`budget-${usage.agent}`}>
              <Input
                id={`budget-${usage.agent}`}
                value={typed}
                inputMode="decimal"
                aria-invalid={bad}
                aria-describedby={`budget-help-${usage.agent}`}
                onChange={(event) => setTyped(event.target.value)}
              />
            </Field>
          </div>
          <Button type="submit" disabled={saving || !changed}>
            Save budget
          </Button>
          <Button
            disabled={saving || allPaused}
            icon={ownSwitchOn ? Play : Pause}
            onClick={() => save(usage.agent, { paused: !ownSwitchOn })}
          >
            {ownSwitchOn ? `Turn on ${info.label}` : `Pause ${info.label}`}
          </Button>
        </form>
        <p
          id={`budget-help-${usage.agent}`}
          className={`mt-2 text-caption ${bad ? "text-danger-ink" : "text-muted"}`}
        >
          {bad
            ? "Type an amount from 0 to 1000, for example 5 or 7.50."
            : "The agent stops at this amount. At 0 it cannot run. A new month starts on the 1st."}
        </p>
        {allPaused ? (
          <p className="mt-1 text-caption text-muted">
            All agents are paused, so this switch is locked.
          </p>
        ) : null}
        {problem ? (
          <div className="mt-2">
            <InlineError>{problemText(problem)}</InlineError>
          </div>
        ) : null}
      </Card>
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
    <Page>
      <PageHeader
        title="Agents"
        actions={
          overview.isSuccess ? (
            allPaused ? (
              <Button
                kind="primary"
                icon={Play}
                disabled={change.isPending}
                onClick={() => setAllPaused(false)}
              >
                Turn all agents back on
              </Button>
            ) : (
              <Button icon={Pause} disabled={change.isPending} onClick={() => setAllPaused(true)}>
                Pause all agents
              </Button>
            )
          ) : undefined
        }
      />

      <Alert
        kind="agent"
        actions={
          <Link to="/approvals" className={buttonClass({ size: "sm" })}>
            Open Approvals
          </Link>
        }
      >
        Agents never publish, send or delete on their own. They make drafts, and you decide.{" "}
        <Link to="/agents/activity" className="text-accent-ink underline">
          Open the activity log
        </Link>
      </Alert>

      {change.isError && workingOn === "all" ? (
        <div className="mt-4">
          <InlineError>{problemText(change.error)}</InlineError>
        </div>
      ) : null}

      {allPaused ? (
        <div className="mt-4">
          <Alert kind="warning">
            All agents are paused. None of them can run until you turn them back on.
          </Alert>
        </div>
      ) : null}

      {overview.isPending ? (
        <div className="mt-4">
          <p role="status" className="sr-only">
            Loading the agents…
          </p>
          <Skeleton rows={3} />
        </div>
      ) : null}
      {overview.isError ? (
        <div className="mt-4">
          <Alert
            kind="danger"
            actions={
              <Button size="sm" onClick={() => overview.refetch()}>
                Try again
              </Button>
            }
          >
            {problemText(overview.error)}
          </Alert>
        </div>
      ) : null}

      {overview.isSuccess ? (
        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
          {overview.data.agents.map((usage) => (
            <AgentCard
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

      <section className="mt-8" aria-labelledby="planned-agents">
        <SectionHeader id="planned-agents" title="Planned later" />
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {PLANNED_AGENTS.map((name) => (
            <li key={name}>
              <Card>
                <p className="text-body-sm text-muted">{name}</p>
              </Card>
            </li>
          ))}
        </ul>
      </section>
    </Page>
  );
}
