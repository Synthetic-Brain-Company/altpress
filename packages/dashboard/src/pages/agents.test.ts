import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { AgentsOverview, AgentUsage } from "../lib/agents";
import { ApiProblem } from "../lib/settings-api";
import { Agents } from "./agents";

// The page links to the activity log. A link needs the router, which these tests do not start.
vi.mock("@tanstack/react-router", async () => {
  const { createElement: h } = await import("react");
  return {
    Link: ({ to, children }: { to: string; children: unknown }) =>
      h("a", { href: to }, children as string),
  };
});

const usage = (over: Partial<AgentUsage> & Pick<AgentUsage, "agent">): AgentUsage => ({
  paused: false,
  monthlyCapCents: 500,
  spentCents: 0,
  state: "ok",
  ...over,
});

const calm = (): AgentsOverview => ({
  allPaused: false,
  agents: [usage({ agent: "research" }), usage({ agent: "newsletter" })],
});

function page(seed: (client: QueryClient) => void): string {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, retryOnMount: false } },
  });
  seed(client);
  // React puts a comment between two pieces of text. A reader never sees it, so it is removed.
  return renderToString(
    createElement(QueryClientProvider, { client }, createElement(Agents)),
  ).replaceAll("<!-- -->", "");
}
const withData = (data: AgentsOverview) => page((client) => client.setQueryData(["agents"], data));

describe("the Agents screen", () => {
  it("says it is loading before the answer comes", () => {
    const html = page(() => {});
    expect(html).toContain("Loading the agents");
    expect(html).not.toContain("Pause all agents");
  });

  it("shows the problem, and a way to try again, when the agents cannot be read", () => {
    const html = page((client) => {
      client
        .getQueryCache()
        .build(client, { queryKey: ["agents"] })
        .setState({
          status: "error",
          error: new ApiProblem("not_allowed", "Only the owner can see the helper agents.", null),
          fetchStatus: "idle",
        } as never);
    });
    expect(html).toContain("Only the owner can see the helper agents.");
    expect(html).toContain("Try again");
  });

  it("tells the owner agents never publish, send or delete, and links to the activity log", () => {
    const html = withData(calm());
    expect(html).toContain("Agents never publish, send or delete on their own.");
    expect(html).toContain('href="/agents/activity"');
  });

  it("shows each agent with its spend, its budget and a progress bar", () => {
    const html = withData(calm());
    expect(html).toContain("Research");
    expect(html).toContain("Newsletter writing");
    expect(html).toContain("$0.00 of $5.00 used this month");
    expect(html).toContain('role="progressbar"');
    expect(html).toContain('aria-label="Research budget used"');
    expect(html).toContain('aria-valuenow="0"');
    expect(html).toContain("Monthly budget in US dollars");
    expect(html).toContain('value="5.00"');
    expect(html).toContain("Save budget");
  });

  it("keeps Save budget off until the budget is changed", () => {
    const save = withData(calm())
      .split("<button")
      .filter((chunk) => chunk.includes("Save budget"));
    expect(save).toHaveLength(2);
    for (const chunk of save) expect(chunk.split(">")[0]).toContain('disabled=""');
  });

  it("colours the bar red only when the budget is used up", () => {
    const used = withData({
      allPaused: false,
      agents: [
        usage({ agent: "research", spentCents: 500, state: "budget_reached" }),
        usage({ agent: "newsletter" }),
      ],
    });
    expect(used.match(/bg-danger-border/g)).toHaveLength(1);
    expect(withData(calm())).not.toContain("bg-danger-border");
  });

  it("says plainly that the Newsletter agent is not built yet, and opens the Research agent", () => {
    const html = withData(calm());
    // Only the Newsletter agent is "coming soon". Research is built (D-114) and has a link.
    expect(html.match(/Coming soon/g)).toHaveLength(1);
    expect(html.match(/This agent is not built yet\. You can set its budget now\./g)).toHaveLength(
      1,
    );
    expect(html).toContain('href="/agents/research"');
    expect(html).toContain("Open Research");
    expect(html).not.toContain("Open Newsletter writing");
  });

  it("has the kill switch and a pause button for each agent when all is well", () => {
    const html = withData(calm());
    expect(html).toContain("Pause all agents");
    expect(html).toContain("Pause Research");
    expect(html).toContain("Pause Newsletter writing");
    expect(html).not.toContain("Turn all agents back on");
    expect(html).not.toContain("All agents are paused");
  });

  it("shows a warning and a used-up budget with an icon and a word each", () => {
    const html = withData({
      allPaused: false,
      agents: [
        usage({ agent: "research", spentCents: 420, state: "warning" }),
        usage({ agent: "newsletter", spentCents: 500, state: "budget_reached" }),
      ],
    });
    expect(html).toContain("Close to the budget");
    expect(html).toContain("$4.20 of $5.00 used this month");
    expect(html).toContain('aria-valuenow="84"');
    expect(html).toContain("Budget used up");
    expect(html).toContain('aria-valuenow="100"');
    expect(html).toContain("It cannot run until next month, unless you raise the budget.");
  });

  it("offers to turn on an agent that was paused by itself", () => {
    const html = withData({
      allPaused: false,
      agents: [
        usage({ agent: "research", paused: true, state: "paused" }),
        usage({ agent: "newsletter" }),
      ],
    });
    expect(html).toContain("Turn on Research");
    expect(html).toContain("Pause Newsletter writing");
    expect(html).toContain("Paused");
    expect(html).toContain("Pause all agents");
  });

  it("when all agents are paused, says so, offers to turn them back on, and locks each switch", () => {
    const html = withData({
      allPaused: true,
      agents: [
        usage({ agent: "research", paused: true, state: "paused" }),
        usage({ agent: "newsletter", paused: true, state: "paused" }),
      ],
    });
    expect(html).toContain(
      "All agents are paused. None of them can run until you turn them back on.",
    );
    expect(html).toContain("Turn all agents back on");
    expect(html).not.toContain("Pause all agents");
    expect(html.match(/All agents are paused, so this switch is locked\./g)).toHaveLength(2);
    // Each agent's own button is disabled while the kill switch is on.
    const buttons = [...html.matchAll(/<button[^>]*>/g)].map((m) => m[0]);
    const own = buttons.filter((tag) => !tag.includes('type="submit"'));
    expect(own.length).toBeGreaterThanOrEqual(3);
    const locked = html
      .split("<button")
      .filter((chunk) => chunk.includes("Pause Research") || chunk.includes("Pause Newsletter"));
    expect(locked).toHaveLength(2);
    // `disabled=""` is the attribute. The word alone is also in a CSS class, so it proves nothing.
    for (const chunk of locked) expect(chunk.split(">")[0]).toContain('disabled=""');
    // On a calm page the same buttons are not locked.
    const calmPage = withData(calm())
      .split("<button")
      .filter((chunk) => chunk.includes("Pause Research"));
    expect(calmPage[0]?.split(">")[0]).not.toContain('disabled=""');
  });

  it("lists the planned agents in a quiet row", () => {
    const html = withData(calm());
    expect(html).toContain("Planned later");
    for (const name of ["Import helper", "Editing and fact-check", "SEO", "CRM"]) {
      expect(html).toContain(name);
    }
  });

  it("uses no em dash anywhere on the page", () => {
    expect(withData(calm())).not.toContain("\u2014");
  });
});
