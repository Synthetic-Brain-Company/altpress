import { call } from "./settings-api";

export type AgentName = "research" | "newsletter";
export type AgentState = "ok" | "warning" | "budget_reached" | "paused";

export interface AgentUsage {
  agent: AgentName;
  paused: boolean;
  monthlyCapCents: number;
  spentCents: number;
  state: AgentState;
}

export interface AgentsOverview {
  allPaused: boolean;
  agents: AgentUsage[];
}

export interface AgentsChange {
  allPaused?: boolean;
  agents?: Partial<Record<AgentName, { paused?: boolean; monthlyCapCents?: number }>>;
}

export const agentsApi = {
  get: () => call<AgentsOverview>("", {}, "/api/v1/agents"),
  change: (change: AgentsChange) =>
    call<AgentsOverview>("", { method: "PATCH", body: JSON.stringify(change) }, "/api/v1/agents"),
};

/** What each agent does, in one sentence, as the owner reads it. */
export interface AgentInfo {
  label: string;
  detail: string;
  /** The page where the agent is used. Empty while the agent is not built. */
  page: string;
}

export const AGENT_INFO: Record<AgentName, AgentInfo> = {
  research: {
    page: "/agents/research",
    label: "Research",
    detail: "Finds sources for a story and hands back a short pack where every fact has a link.",
  },
  newsletter: {
    page: "/agents/newsletter",
    label: "Newsletter writing",
    detail: "Turns your posts and notes into a newsletter draft for you to edit.",
  },
};

/** Agents that are planned. They are shown in a quiet row, so writers know what is coming. */
export const PLANNED_AGENTS = [
  "Import helper",
  "Editing and fact-check",
  "SEO",
  "Social repurposing",
  "Subscriber growth",
  "Sales and marketing",
  "CRM",
];

/** The words for each state. Every state has an icon and a word, never colour alone. */
export const STATE_TEXT: Record<AgentState, { label: string; detail: string }> = {
  ok: { label: "On", detail: "It can run when you ask." },
  warning: {
    label: "Close to the budget",
    detail: "It has used 80% or more of this month's budget.",
  },
  budget_reached: {
    label: "Budget used up",
    detail: "It cannot run until next month, unless you raise the budget.",
  },
  paused: { label: "Paused", detail: "It cannot run until you turn it back on." },
};

/** Cents as dollars, for example 320 is "$3.20". A fraction of a cent is rounded to the cent. */
export function dollars(cents: number): string {
  return `$${(Math.round(cents) / 100).toFixed(2)}`;
}

/** How much of the budget is used, as a whole number from 0 to 100. A budget of 0 is all used. */
export function percentUsed(spentCents: number, capCents: number): number {
  if (capCents <= 0) return 100;
  return Math.min(100, Math.floor((spentCents / capCents) * 100));
}

/** The most a monthly budget can be, in cents. The server refuses more. */
export const MAX_CAP_CENTS = 100_000;

/**
 * A budget as the owner types it ("5", "5.5", "$5.50") to cents. Returns null when it is not a
 * plain amount with up to two decimals, or when it is more than 1,000 dollars.
 */
export function centsFromTyped(typed: string): number | null {
  const match = /^\$?\s*(\d{1,4})(?:\.(\d{1,2}))?$/.exec(typed.trim());
  if (!match) return null;
  const cents = Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
  return cents <= MAX_CAP_CENTS ? cents : null;
}
