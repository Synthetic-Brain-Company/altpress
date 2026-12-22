import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  failureReason,
  parseDatabaseId,
  parseKvId,
  parseWorkersDevUrl,
  type Runner,
  type RunOptions,
  type RunResult,
} from "./cf.ts";
import { renderConfig, slugify } from "./config.ts";
import { planOwner } from "./owner.ts";
import { makeSecrets, type SiteSecrets } from "./secrets.ts";

/** Where most readers are. It sets the place where Cloudflare keeps the database and files. */
export const REGIONS = {
  wnam: "Western North America",
  enam: "Eastern North America",
  weur: "Western Europe",
  eeur: "Eastern Europe",
  apac: "Asia and the Pacific (including India)",
  oc: "Oceania",
} as const;
export type Region = keyof typeof REGIONS;

export interface SetupAnswers {
  siteName: string;
  ownerName: string;
  ownerEmail: string;
  region: Region;
  /** The address the site will use, for example https://example.com. Empty means use workers.dev. */
  siteUrl: string;
}

export interface SetupOptions {
  /** The folder that holds the downloaded app (the repo root). */
  appDir: string;
  /** Print the plan and run nothing. */
  dryRun: boolean;
  runner: Runner;
  log: (line: string) => void;
  now: () => number;
  /** Test hook: secrets for the site. */
  secrets?: SiteSecrets;
}

export class SetupError extends Error {}

const SECRET_NAMES = ["MASTER_KEY", "FINGERPRINT_KEY", "BETTER_AUTH_SECRET"] as const;
const PLACEHOLDER_URL = "https://pending.invalid";

/** The plan, in plain words, for --dry-run and for the start of a real run. */
export function describePlan(answers: SetupAnswers): string[] {
  const name = slugify(answers.siteName);
  return [
    "Install the app on this computer.",
    "Sign in to Cloudflare (a browser window opens).",
    `Create a D1 database and an R2 bucket named "${name}" in ${REGIONS[answers.region]}, and a KV namespace.`,
    "Make three secret keys on this computer. They are not shown or saved in a file.",
    "Write apps/worker/cloudflare.config.ts for your site.",
    "Run the database migrations.",
    "Deploy the site, and save the three keys as Worker secrets.",
    `Create the owner account for ${answers.ownerEmail}.`,
    "Print your dashboard address and your first sign-in link.",
  ];
}

/** True only when `cf whoami --json` says somebody is signed in with a token that works. */
export function isSignedIn(result: RunResult): boolean {
  if (result.code !== 0) return false;
  const start = result.stdout.indexOf("{");
  const end = result.stdout.lastIndexOf("}");
  if (start < 0) return false;
  try {
    const body: unknown = JSON.parse(result.stdout.slice(start, end + 1));
    if (!body || typeof body !== "object") return false;
    const tokenOk = !("tokenValid" in body) || body.tokenValid !== false;
    return "authenticated" in body && body.authenticated === true && tokenOk;
  } catch {
    return false;
  }
}

/** Runs the steps. Each step that fails stops the run with a message that says what to do next. */
export async function runSetup(answers: SetupAnswers, options: SetupOptions): Promise<void> {
  const { runner, log } = options;
  const name = slugify(answers.siteName);
  const workerDir = join(options.appDir, "apps", "worker");
  const cf = (args: string[], extra: RunOptions = {}): Promise<RunResult> =>
    runner.run(["pnpm", "exec", "cf", ...args], { cwd: workerDir, ...extra });

  async function must(step: string, result: Promise<RunResult>, hint: string): Promise<string> {
    const done = await result;
    if (done.code !== 0) {
      const reason = failureReason(done);
      throw new SetupError(
        `${step} did not work.${reason ? ` Cloudflare said: ${reason}` : ""} ${hint}`,
      );
    }
    return `${done.stdout}\n${done.stderr}`;
  }

  if (options.dryRun) {
    log("Dry run. Nothing will be created or changed. These are the steps:");
    for (const [index, line] of describePlan(answers).entries()) log(`${index + 1}. ${line}`);
    return;
  }

  log("Installing the app (this takes a minute)...");
  await must(
    "Installing the app",
    runner.run(["pnpm", "install", "--frozen-lockfile"], { cwd: options.appDir }),
    "Check that Node 22 or newer and pnpm are installed (run: corepack enable), then run the command again.",
  );

  log("Signing in to Cloudflare...");
  if (!isSignedIn(await cf(["whoami", "--json"]))) {
    await must(
      "Signing in to Cloudflare",
      cf(["auth", "login"], { inherit: true }),
      "Run the command again.",
    );
    if (!isSignedIn(await cf(["whoami", "--json"]))) {
      throw new SetupError(
        "Signing in to Cloudflare did not work. Run the command again, and finish the sign-in in the browser window.",
      );
    }
  }

  log("Creating the database, the file bucket and the KV namespace...");
  const databaseOutput = await must(
    "Creating the database",
    cf(["d1", "create", "--name", name, "--primary-location-hint", answers.region]),
    "A database with this name may already exist. Pick another site name and run the command again.",
  );
  const databaseId = parseDatabaseId(databaseOutput);
  if (!databaseId)
    throw new SetupError(
      "Creating the database worked, but its ID is not in the answer. Find it with `cf d1 list` and ask for help.",
    );

  const kvOutput = await must(
    "Creating the KV namespace",
    cf(["kv", "namespaces", "create", "--title", name]),
    `The database "${name}" was created. Delete it in the Cloudflare dashboard before you run the command again.`,
  );
  const kvId = parseKvId(kvOutput);
  if (!kvId)
    throw new SetupError(
      "Creating the KV namespace worked, but its ID is not in the answer. Find it with `cf kv namespaces list`.",
    );

  await must(
    "Creating the file bucket",
    cf(["r2", "buckets", "create", "--name", name, "--location-hint", answers.region]),
    `The database and the KV namespace named "${name}" were created. Delete them in the Cloudflare dashboard before you run the command again.`,
  );

  const secrets = options.secrets ?? makeSecrets();
  const configPath = join(workerDir, "cloudflare.config.ts");
  const writeConfig = (siteUrl: string) =>
    writeFile(configPath, renderConfig({ name, siteUrl, databaseId, kvId, bucket: name }), "utf8");
  let siteUrl = answers.siteUrl || PLACEHOLDER_URL;
  await writeConfig(siteUrl);

  log("Running the database migrations...");
  await must(
    "The database migrations",
    cf([
      "d1",
      "migrations",
      "apply",
      databaseId,
      "--dir",
      join(options.appDir, "packages", "db", "migrations"),
    ]),
    "Your resources were created. Run the command again after you delete them, or ask for help.",
  );

  // The first deploy must bring the three secrets with it: the config asks for them, and there is
  // no earlier version to copy them from. They go in a short-lived file in the system temp folder
  // that only this user can read. It is removed when the deploys are done, even after a failure.
  const secretsDir = await mkdtemp(join(tmpdir(), "altpress-secrets-"));
  const secretsFile = join(secretsDir, "secrets.json");
  await writeFile(secretsFile, JSON.stringify(secrets), { mode: 0o600 });
  const deploy = async () =>
    must(
      "The deploy",
      cf(["deploy", "--secrets-file", secretsFile]),
      "Your resources were created and the database is ready. Run `pnpm exec cf deploy` in apps/worker after you fix the problem above.",
    );

  try {
    log("Deploying the site...");
    let deployed = await deploy();
    if (!answers.siteUrl) {
      const found = parseWorkersDevUrl(deployed);
      if (!found) {
        throw new SetupError(
          "The site was deployed, but its address is not in the answer. Put your site address in SITE_URL in apps/worker/cloudflare.config.ts and deploy again.",
        );
      }
      siteUrl = found;
      await writeConfig(siteUrl);
      log("Deploying again with your site address...");
      deployed = await deploy();
    }
  } finally {
    await rm(secretsDir, { recursive: true, force: true });
  }

  const saved = await cf(["workers", "secrets", "list", "--worker", name]);
  const missing = SECRET_NAMES.filter((secret) => !saved.stdout.includes(secret));
  if (saved.code !== 0 || missing.length > 0) {
    log(`Warning: these secrets are not on the Worker yet: ${missing.join(", ") || "unknown"}.`);
    log("Without them the site cannot sign anyone in. Ask for help before you share the address.");
  }

  log("Creating the owner account...");
  const owner = await planOwner({
    email: answers.ownerEmail,
    name: answers.ownerName,
    siteUrl,
    now: options.now(),
  });
  await must(
    "Creating the owner account",
    cf(["d1", "query", databaseId, "--batch", JSON.stringify(owner.statements)]),
    "The site is deployed, but nobody can sign in yet. Ask for help.",
  );

  log("");
  log("Your site is ready.");
  log(`Dashboard: ${siteUrl.replace(/\/+$/, "")}/admin/`);
  log("Your first sign-in link works once and lasts 15 minutes:");
  log(owner.signInLink);
  log("");
  log("Next: open the link, then connect Resend in the setup steps so the site can send email.");
}

/** Reads the config the command wrote, for a check after a run. */
export function readConfig(appDir: string): Promise<string> {
  return readFile(join(appDir, "apps", "worker", "cloudflare.config.ts"), "utf8");
}
