// Starts the site for the browser tests (D-144): local only, with made-up secrets, ENV=test so
// emails go to the fake outbox, and the sample data (owner@example.com). Playwright runs this.
import { spawn, spawnSync } from "node:child_process";
import { closeSync, copyFileSync, existsSync, openSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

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
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    stopSite();
    process.exit(0);
  });
}
// The site writes to a file, not to our output. Its helper programs outlive it and would keep our
// output open, so Playwright would wait for them for ever when the tests end (seen on CI).
const LOG = join(tmpdir(), "altpress-e2e-site.log");
const logFd = openSync(LOG, "w");
const server = spawn("pnpm", ["--filter", "@altpress/worker", "dev"], {
  stdio: ["ignore", logFd, logFd],
});
closeSync(logFd);
server.on("exit", async (code) => {
  if (code !== 0) {
    console.error(readFileSync(LOG, "utf8"));
    process.exit(code ?? 1);
  }
  for (;;) {
    await new Promise((done) => setTimeout(done, 1000));
    try {
      if (!(await fetch(HEALTH)).ok) process.exit(1);
    } catch {
      process.exit(1);
    }
  }
});
