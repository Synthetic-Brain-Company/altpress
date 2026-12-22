#!/usr/bin/env node
import { access, readdir, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { createInterface } from "node:readline";
import { nodeRunner } from "./cf.ts";
import { downloadRelease, latestVersion } from "./download.ts";
import { REGIONS, type Region, runSetup, SetupError } from "./setup.ts";
import { runUpdate, VERSION_FILE } from "./update.ts";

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

interface Flags {
  dryRun: boolean;
  version?: string;
  dir: string;
}

function parseFlags(args: string[]): Flags {
  const flags: Flags = { dryRun: false, dir: "." };
  for (let index = 0; index < args.length; index++) {
    const arg = args[index];
    if (arg === "--dry-run") flags.dryRun = true;
    else if (arg === "--version") flags.version = args[++index];
    else if (arg && !arg.startsWith("-")) flags.dir = arg;
    else
      throw new SetupError(
        `Unknown option "${arg}". Use --dry-run, --version <number>, or a folder name.`,
      );
  }
  return flags;
}

async function main() {
  const flags = parseFlags(process.argv.slice(2));
  const ask = createAsk();
  const say = (line: string) => console.log(line);

  say("AltPress setup. Your words. Your audience. On your own press.\n");
  const siteName = (await ask.question("Name of your publication: ")).trim();
  const ownerName = (await ask.question("Your name: ")).trim();
  const ownerEmail = (await ask.question("Your email address: ")).trim();
  if (!siteName || !ownerName) throw new SetupError("A name is needed. Run the command again.");
  if (!EMAIL.test(ownerEmail))
    throw new SetupError("That does not look like an email address. Run the command again.");

  say("\nWhere are most of your readers?");
  const regions = Object.entries(REGIONS) as [Region, string][];
  for (const [index, [, label]] of regions.entries()) say(`  ${index + 1}. ${label}`);
  const picked = Number((await ask.question("Number [5]: ")).trim() || "5");
  const region = regions[picked - 1]?.[0];
  if (!region) throw new SetupError("Pick a number from the list. Run the command again.");

  const domain = (
    await ask.question(
      "Your site address, for example https://example.com (press Enter to use a free workers.dev address): ",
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
    const version = flags.version ?? (await latestVersion(fetch));
    say(`\nDownloading AltPress ${version}...`);
    try {
      await downloadRelease(version, appDir, fetch, nodeRunner);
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

/** `create-altpress update`: updates the site in this folder (or the folder named). */
async function updateMain(args: string[]) {
  const flags = parseFlags(args);
  const ask = createAsk();
  try {
    await runUpdate({
      appDir: resolve(flags.dir),
      version: flags.version,
      dryRun: flags.dryRun,
      runner: nodeRunner,
      fetch,
      download: (version, dir) => downloadRelease(version, dir, fetch, nodeRunner),
      latest: () => latestVersion(fetch),
      confirm: async (question) => /^(y|yes)$/i.test((await ask.question(question)).trim()),
      log: (line) => console.log(line),
    });
  } finally {
    ask.close();
  }
}

const command = process.argv[2] === "update" ? updateMain(process.argv.slice(3)) : main();
command.catch((problem: unknown) => {
  const reason =
    problem instanceof Error ? problem.message : "Setup stopped. Run the command again.";
  // A network error says only "fetch failed". The real reason is in its cause.
  const cause = problem instanceof Error && problem.cause instanceof Error ? problem.cause : null;
  console.error(`\n${reason}${cause ? ` (${cause.message})` : ""}`);
  process.exit(1);
});
