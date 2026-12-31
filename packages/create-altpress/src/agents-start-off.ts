/**
 * What a new site saves as `agents.controls` (D-148): both helper agents paused, the kill switch
 * not used, the cap at the default of 5 US dollars. The owner turns an agent on from Agents in the
 * dashboard. The shape is the one `packages/core/src/agent-runs.ts` reads, and a Workers test
 * checks that. This file has no imports, so that test can read it.
 */
export const AGENTS_START_OFF = JSON.stringify({
  allPaused: false,
  agents: {
    research: { paused: true, monthlyCapCents: 500 },
    newsletter: { paused: true, monthlyCapCents: 500 },
  },
});

/** The SQL that saves it. A row that is already there is kept, so a second run changes nothing. */
export function agentsStartOffStatement(now: number): { sql: string; params: string[] } {
  return {
    sql: `INSERT OR IGNORE INTO settings (key, value, updated_at) VALUES ('agents.controls', ?, ${Math.trunc(now)})`,
    params: [AGENTS_START_OFF],
  };
}
