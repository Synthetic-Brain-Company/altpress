import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { agentsStartOffStatement } from "./agents-start-off.ts";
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
import { samplesFlagStatement } from "./samples-flag.ts";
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
    `Create the owner account for ${answers.ownerEmail}, and start with the helper agents switched off.`,
    "Ask for a few sample posts, so your site has something to show on the first visit.",
    "Print your dashboard address and your first sign-in link.",
  ];
}

/**
 * A piece of text as a SQL string. A single quote is doubled. A double quote and a percent sign
 * are written with `char()`, because the Windows command line loses the first and expands the second.
 */
export function sqlLiteral(text: string): string {
  const safe = text
    .replace(/'/g, "''")
    .replace(/"/g, "'||char(34)||'")
    .replace(/%/g, "'||char(37)||'");
  return `'${safe}'`;
}

/** Puts each `?` of the SQL in order with its text as a SQL string. */
export function inlineParams(sql: string, params: string[]): string {
  let index = 0;
  return sql.replace(/\?/g, () => sqlLiteral(params[index++] ?? ""));
}

/** True when `text` holds `name` as a whole name, not as a part of a longer one. */
export function hasName(text: string, name: string): boolean {
  return new RegExp(`(?<![\\w-])${name}(?![\\w-])`).test(text);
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
        `${step} did not work.${reason ? ` Cloudflare said: ${reason}` : ""} ${hint}`.trim(),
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

  // Check the names first, so nothing is created when a name is taken. A deploy with the name of an
  // old Worker would replace that Worker, so the Worker name is checked too.
  log("Checking that the names are free...");
  const lists: [string, string[]][] = [
    ["a database", ["d1", "list", "--name", name]],
    ["a KV namespace", ["kv", "namespaces", "list", "--per-page", "1000"]],
    ["a file bucket", ["r2", "buckets", "list", "--name-contains", name]],
    ["a Worker", ["workers", "list", "--per-page", "100"]],
  ];
  const taken: string[] = [];
  for (const [label, args] of lists) {
    const found = await cf(args);
    if (found.code === 0 && hasName(found.stdout, name)) taken.push(label);
  }
  if (taken.length > 0) {
    throw new SetupError(
      `Your Cloudflare account already has ${taken.join(", ")} named "${name}". Nothing was created. Run the command again with a different publication name, or delete the old ones in the Cloudflare dashboard first.`,
    );
  }

  // What this run made, so a failure before the first deploy can remove it again.
  const made: { label: string; args: string[] }[] = [];
  let deployedOnce = false;
  // A deploy that fails half way can still leave the Worker behind (D-154).
  let deployStarted = false;
  let databaseId = "";
  const secrets = options.secrets ?? makeSecrets();
  const configPath = join(workerDir, "cloudflare.config.ts");
  let siteUrl = answers.siteUrl || PLACEHOLDER_URL;

  try {
    log("Creating the database...");
    const databaseOutput = await must(
      "Creating the database",
      cf(["d1", "create", "--name", name, "--primary-location-hint", answers.region]),
      "If the name is taken, pick another site name.",
    );
    const newDatabaseId = parseDatabaseId(databaseOutput);
    if (!newDatabaseId)
      throw new SetupError(
        "Creating the database worked, but its ID is not in the answer. Find it with `cf d1 list` and ask for help.",
      );
    databaseId = newDatabaseId;
    made.push({ label: "the database", args: ["d1", "delete", databaseId] });

    log("Creating the KV namespace...");
    const kvOutput = await must(
      "Creating the KV namespace",
      cf(["kv", "namespaces", "create", "--title", name]),
      "",
    );
    const kvId = parseKvId(kvOutput);
    if (!kvId)
      throw new SetupError(
        "Creating the KV namespace worked, but its ID is not in the answer. Find it with `cf kv namespaces list`.",
      );
    made.push({ label: "the KV namespace", args: ["kv", "namespaces", "delete", kvId] });

    log("Creating the file bucket...");
    await must(
      "Creating the file bucket",
      cf(["r2", "buckets", "create", "--name", name, "--location-hint", answers.region]),
      "",
    );
    made.push({ label: "the file bucket", args: ["r2", "buckets", "delete", name] });

    const writeConfig = (url: string) =>
      writeFile(
        configPath,
        renderConfig({ name, siteUrl: url, databaseId, kvId, bucket: name }),
        "utf8",
      );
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
      "",
    );

    // The first deploy must bring the three secrets with it: the config asks for them, and there is
    // no earlier version to copy them from. They go in a short-lived file in the system temp folder
    // that only this user can read. It is removed when the deploys are done, even after a failure.
    const secretsDir = await mkdtemp(join(tmpdir(), "altpress-secrets-"));
    const secretsFile = join(secretsDir, "secrets.json");
    await writeFile(secretsFile, JSON.stringify(secrets), { mode: 0o600 });
    const deploy = async (hint: string) =>
      must("The deploy", cf(["deploy", "--secrets-file", secretsFile]), hint);

    try {
      log("Deploying the site...");
      deployStarted = true;
      const deployed = await deploy("");
      deployedOnce = true;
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
        await deploy(
          "The site is online but still has a temporary address. Run `pnpm exec cf deploy` in apps/worker after you fix the problem above.",
        );
      }
    } finally {
      await rm(secretsDir, { recursive: true, force: true });
    }
  } catch (problem) {
    // Before the first deploy the resources hold nothing, so remove them. Then the owner can run
    // the command again with the same name.
    if (problem instanceof SetupError && !deployedOnce && made.length > 0) {
      // The name was free when this run began, so a Worker with this name was made by this run.
      // It holds the database, bucket and KV namespace, so it goes first.
      if (
        deployStarted &&
        hasName((await cf(["workers", "list", "--per-page", "100"])).stdout, name)
      ) {
        made.push({ label: "the Worker", args: ["workers", "delete", name, "--force"] });
      }
      const stuck: string[] = [];
      const reasons: string[] = [];
      for (const item of [...made].reverse()) {
        const removed = await cf(item.args);
        if (removed.code !== 0) {
          stuck.push(item.label);
          const why = failureReason(removed);
          if (why) reasons.push(`${item.label}: ${why}`);
        }
      }
      problem.message +=
        stuck.length === 0
          ? ` The ${made.some((item) => item.label === "the Worker") ? "Worker, " : ""}database, bucket and KV namespace this run made were removed, so you can run the command again.`
          : ` This run made ${made.map((item) => item.label).join(", ")}. Removing ${stuck.join(", ")} did not work.${reasons.length > 0 ? ` Cloudflare said: ${reasons.join(" | ")}` : ""} Delete ${stuck.length === 1 ? "it" : "them"} in the Cloudflare dashboard before you run the command again.`;
    }
    throw problem;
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
  // One query for each statement, with the text put into the SQL as safe literals. A JSON argument
  // does not survive the Windows command line (its double quotes are lost), and a SQL text with no
  // double quotes does.
  for (const statement of owner.statements) {
    await must(
      "Creating the owner account",
      cf(["d1", "query", databaseId, "--sql", inlineParams(statement.sql, statement.params)]),
      "The site is deployed, but nobody can sign in yet. Ask for help.",
    );
  }

  // Sample posts (D-151). The site installs them itself the first time it runs. A failure here is not
  // worth stopping for: the site works, and the owner can write a first post without them.
  log("Setting up the sample posts...");
  const samples = samplesFlagStatement(options.now());
  const asked = await cf(["d1", "query", databaseId, "--sql", samples.sql]);
  if (asked.code !== 0) {
    log(
      "Note: the sample posts could not be set up. Your site works. You can write your own first post.",
    );
  }

  // A new site starts with both helper agents paused (D-148). The owner turns them on.
  log("Switching the helper agents off...");
  const agents = agentsStartOffStatement(options.now());
  await must(
    "Switching the helper agents off",
    cf(["d1", "query", databaseId, "--sql", inlineParams(agents.sql, agents.params)]),
    "The site is deployed and your account exists, but the helper agents are not switched off. Open Agents in the dashboard and pause them, or ask for help.",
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
