// Starts the site for the browser tests (D-144): local only, with made-up secrets, ENV=test so
// emails go to the fake outbox, and the sample data (owner@example.com). Playwright runs this.
import { spawn, spawnSync } from "node:child_process";
import { copyFileSync, existsSync } from "node:fs";

const VARS = "apps/worker/.dev.vars";
// Made-up secrets for this computer only. A file you made yourself is left alone.
if (!existsSync(VARS)) copyFileSync(`${VARS}.example`, VARS);
// ENV=test and the local site address come from this switch (apps/worker/cloudflare.config.ts).
process.env.ALTPRESS_E2E = "1";

for (const script of ["db:migrate:local", "db:seed"]) {
  const run = spawnSync("pnpm", ["-s", script], { stdio: "inherit" });
  if (run.status !== 0) process.exit(run.status ?? 1);
}

// Some setups start the dev server in the background and return at once. Either way, this script
// stays alive while the site answers, and stops the site when Playwright stops this script.
const HEALTH = "http://localhost:4321/api/v1/health";
const stopSite = () =>
  spawnSync("pnpm", ["--filter", "@altpress/worker", "exec", "astro", "dev", "stop"], {
    stdio: "ignore",
  });
// The server may stay attached to this script (as on CI), with child programs of its own. Stop the
// whole group, or the run never ends because they still hold its output open.
const server = spawn("pnpm", ["--filter", "@altpress/worker", "dev"], {
  stdio: "inherit",
  detached: true,
});
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    stopSite();
    try {
      process.kill(-server.pid, "SIGTERM");
    } catch {
      // It was already gone.
    }
    process.exit(0);
  });
}
server.on("exit", async (code) => {
  if (code !== 0) process.exit(code ?? 1);
  for (;;) {
    await new Promise((done) => setTimeout(done, 1000));
    try {
      if (!(await fetch(HEALTH)).ok) process.exit(1);
    } catch {
      process.exit(1);
    }
  }
});
