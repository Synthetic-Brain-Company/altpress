/**
 * What a new site saves to ask for sample content (D-151): one setting, `samples.pending`. The app
 * installs the sample posts itself the first time it runs, then deletes the setting. Setup is the
 * only thing that saves it. `altpress update` never does, so an existing site never gets samples.
 * This file has no imports, so a test in apps/worker can read it and check that the name is the one
 * `packages/core/src/samples.ts` looks for.
 */
export const SAMPLES_PENDING_KEY = "samples.pending";

/** The SQL that saves it. A row that is already there is kept. */
export function samplesFlagStatement(now: number): { sql: string; params: string[] } {
  return {
    sql: `INSERT OR IGNORE INTO settings (key, value, updated_at) VALUES ('${SAMPLES_PENDING_KEY}', 'true', ${Math.trunc(now)})`,
    params: [],
  };
}
