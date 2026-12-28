import { afterEach, describe, expect, it, vi } from "vitest";
import {
  AGENT_INFO,
  agentsApi,
  centsFromTyped,
  dollars,
  MAX_CAP_CENTS,
  PLANNED_AGENTS,
  percentUsed,
  STATE_TEXT,
} from "./agents";

afterEach(() => vi.unstubAllGlobals());

function fake(answer: unknown, status = 200) {
  const calls: { url: string; init: RequestInit }[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return new Response(JSON.stringify(answer), {
      status,
      headers: { "content-type": "application/json" },
    });
  });
  return calls;
}

describe("the agents calls", () => {
  it("reads the overview from /api/v1/agents", async () => {
    const overview = { allPaused: false, agents: [] };
    const calls = fake(overview);
    expect(await agentsApi.get()).toEqual(overview);
    expect(calls[0]?.url).toBe("/api/v1/agents");
    expect(calls[0]?.init.method).toBeUndefined();
  });

  it("changes with PATCH and sends only what it is given", async () => {
    const calls = fake({ allPaused: true, agents: [] });
    await agentsApi.change({ allPaused: true });
    expect(calls[0]?.url).toBe("/api/v1/agents");
    expect(calls[0]?.init.method).toBe("PATCH");
    expect(JSON.parse(String(calls[0]?.init.body))).toEqual({ allPaused: true });
  });

  it("shows the server's words when it refuses", async () => {
    fake({ error: { code: "invalid_input", message: "Pick a smaller budget.", field: null } }, 400);
    await expect(
      agentsApi.change({ agents: { research: { monthlyCapCents: 1 } } }),
    ).rejects.toMatchObject({ message: "Pick a smaller budget." });
  });
});

describe("dollars", () => {
  it("writes cents as dollars with two decimals", () => {
    expect(dollars(0)).toBe("$0.00");
    expect(dollars(5)).toBe("$0.05");
    expect(dollars(320)).toBe("$3.20");
    expect(dollars(500)).toBe("$5.00");
    expect(dollars(100_000)).toBe("$1000.00");
  });

  it("rounds a fraction of a cent to the cent", () => {
    expect(dollars(0.12)).toBe("$0.00");
    expect(dollars(1.6)).toBe("$0.02");
  });
});

describe("percentUsed", () => {
  it("is the share used, rounded down, and never over 100", () => {
    expect(percentUsed(0, 500)).toBe(0);
    expect(percentUsed(399, 500)).toBe(79);
    expect(percentUsed(400, 500)).toBe(80);
    expect(percentUsed(500, 500)).toBe(100);
    expect(percentUsed(900, 500)).toBe(100);
  });

  it("counts a budget of 0 as all used", () => {
    expect(percentUsed(0, 0)).toBe(100);
  });
});

describe("centsFromTyped", () => {
  it("reads a plain amount with up to two decimals", () => {
    expect(centsFromTyped("5")).toBe(500);
    expect(centsFromTyped("5.5")).toBe(550);
    expect(centsFromTyped("5.05")).toBe(505);
    expect(centsFromTyped("0")).toBe(0);
    expect(centsFromTyped("0.01")).toBe(1);
    expect(centsFromTyped(" $12.40 ")).toBe(1240);
    expect(centsFromTyped("1000")).toBe(MAX_CAP_CENTS);
  });

  it("refuses anything else", () => {
    const bad = ["", " ", "abc", "-1", "5.555", "5.", ".5", "1,000", "1000.01", "1001", "12345"];
    for (const typed of [...bad, "5 dollars", "1e3"]) {
      expect(centsFromTyped(typed), typed).toBeNull();
    }
  });
});

describe("the words", () => {
  it("name both agents and say what they do", () => {
    expect(Object.keys(AGENT_INFO).sort()).toEqual(["newsletter", "research"]);
    for (const info of Object.values(AGENT_INFO)) {
      expect(info.label.length).toBeGreaterThan(0);
      expect(info.detail.endsWith(".")).toBe(true);
    }
  });

  it("have a label and a detail for every state, with no em dash", () => {
    expect(Object.keys(STATE_TEXT).sort()).toEqual(["budget_reached", "ok", "paused", "warning"]);
    for (const text of [...Object.values(STATE_TEXT), ...Object.values(AGENT_INFO)]) {
      expect(JSON.stringify(text)).not.toContain("\u2014");
    }
  });

  it("list the planned agents once each", () => {
    expect(new Set(PLANNED_AGENTS).size).toBe(PLANNED_AGENTS.length);
    expect(PLANNED_AGENTS).not.toContain("Research");
  });
});
