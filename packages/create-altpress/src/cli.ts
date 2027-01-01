#!/usr/bin/env node
import { access, readdir, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { createInterface } from "node:readline";
import { nodeRunner } from "./cf.ts";
import { downloadRelease, latestVersion } from "./download.ts";
import { parseFlags } from "./flags.ts";
import { copyLocal, localVersion } from "./local.ts";
import { REGIONS, type Region, runSetup, SetupError } from "./setup.ts";
import { createUi, detectStyle } from "./ui.ts";
import { runUpdate, VERSION_FILE } from "./update.ts";

// One step for each "Doing something..." line the setup prints (download, install, sign in, and so on).
const SETUP_STEPS = 12;
const ui = createUi({
  write: (text) => process.stdout.write(text),
  style: detectStyle(process.env, Boolean(process.stdout.isTTY), process.platform),
  total: process.argv[2] === "update" ? undefined : SETUP_STEPS,
});
// Ctrl+C or a crash must not leave the cursor hidden.
process.on("exit", () => ui.dispose());

/** Asks one question at a time. It also works when the answers are piped in and the input ends. */
function createAsk() {
  const rl = createInterface({ input: process.stdin, terminal: false });
  const lines: string[] = [];
  const waiting: { resolve: (line: string) => void; reject: (problem: Error) => void }[] = [];
  let ended = false;
  rl.on("line", (line) => {
    const next = waiting.shift();
    if (next) next.resolve(line);
    else lines.push(line);
  });
  rl.on("close", () => {
    ended = true;
    for (const next of waiting.splice(0))
      next.reject(new SetupError("The answers ended too soon. Run the command again."));
  });
  return {
    question(text: string): Promise<string> {
      process.stdout.write(text);
      const ready = lines.shift();
      if (ready !== undefined) return Promise.resolve(ready);
      if (ended)
        return Promise.reject(new SetupError("The answers ended too soon. Run the command again."));
      return new Promise((resolve, reject) => waiting.push({ resolve, reject }));
    },
    close: () => rl.close(),
  };
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

async function main() {
  const flags = parseFlags(process.argv.slice(2));
  const ask = createAsk();
  const say = ui.log;

  ui.banner();
  const siteName = (await ask.question(ui.prompt("Name of your publication"))).trim();
  const ownerName = (await ask.question(ui.prompt("Your name"))).trim();
  const ownerEmail = (await ask.question(ui.prompt("Your email address"))).trim();
  if (!siteName || !ownerName) throw new SetupError("A name is needed. Run the command again.");
  if (!EMAIL.test(ownerEmail))
    throw new SetupError("That does not look like an email address. Run the command again.");

  say("\nWhere are most of your readers?");
  const regions = Object.entries(REGIONS) as [Region, string][];
  for (const [index, [, label]] of regions.entries()) say(ui.choice(index + 1, label));
  const picked = Number((await ask.question(ui.prompt("Number", "[5]"))).trim() || "5");
  const region = regions[picked - 1]?.[0];
  if (!region) throw new SetupError("Pick a number from the list. Run the command again.");

  const domain = (
    await ask.question(
      ui.prompt(
        "Your site address, for example https://example.com",
        "(press Enter to use a free workers.dev address)",
      ),
    )
  ).trim();
  if (domain && !/^https:\/\/[A-Za-z0-9.-]+$/.test(domain)) {
    throw new SetupError(
      "The site address starts with https:// and has no path. Run the command again.",
    );
  }
  ask.close();

  const appDir = resolve(flags.dir);
  if (!flags.dryRun) {
    const exists = await access(appDir).then(
      () => true,
      () => false,
    );
    if (exists && (await readdir(appDir)).length > 0) {
      throw new SetupError(`The folder ${appDir} is not empty. Pick an empty folder.`);
    }
    const version = flags.from
      ? await localVersion(resolve(flags.from))
      : (flags.version ?? (await latestVersion(fetch)));
    say("");
    say(
      flags.from
        ? `Copying AltPress from ${resolve(flags.from)}...`
        : `Downloading AltPress ${version}...`,
    );
    try {
      if (flags.from) await copyLocal(flags.from, appDir);
      else await downloadRelease(version, appDir, fetch, nodeRunner);
    } catch (problem) {
      await rm(appDir, { recursive: true, force: true });
      throw problem;
    }
    await writeFile(join(appDir, VERSION_FILE), `${version.replace(/^v/, "")}\n`, "utf8");
  }

  await runSetup(
    { siteName, ownerName, ownerEmail, region, siteUrl: domain },
    { appDir, dryRun: flags.dryRun, runner: nodeRunner, log: say, now: Date.now },
  );
}

/** `altpress update`: updates the site in this folder (or the folder named). */
async function updateMain(args: string[]) {
  const flags = parseFlags(args);
  const ask = createAsk();
  try {
    await runUpdate({
      appDir: resolve(flags.dir),
      version: flags.from ? await localVersion(resolve(flags.from)) : flags.version,
      local: flags.from !== undefined,
      dryRun: flags.dryRun,
      runner: nodeRunner,
      fetch,
      download: (version, dir) =>
        flags.from ? copyLocal(flags.from, dir) : downloadRelease(version, dir, fetch, nodeRunner),
      latest: () => latestVersion(fetch),
      confirm: async (question) => /^(y|yes)$/i.test((await ask.question(question)).trim()),
      log: ui.log,
    });
  } finally {
    ask.close();
    ui.end();
  }
}

const command = process.argv[2] === "update" ? updateMain(process.argv.slice(3)) : main();
command.catch((problem: unknown) => {
  const reason =
    problem instanceof Error ? problem.message : "Setup stopped. Run the command again.";
  // A network error says only "fetch failed". The real reason is in its cause.
  const cause = problem instanceof Error && problem.cause instanceof Error ? problem.cause : null;
  console.error(ui.failed(`${reason}${cause ? ` (${cause.message})` : ""}`));
  process.exit(1);
});
