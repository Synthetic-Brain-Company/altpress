import { cp, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { failureReason, type Runner, type RunOptions, type RunResult } from "./cf.ts";
import { renderConfig, type SiteConfig } from "./config.ts";
import type { Fetch } from "./download.ts";

export class UpdateError extends Error {}

export const VERSION_FILE = ".altpress-version";
const VERSION = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;
const SECRET_NAMES = ["MASTER_KEY", "FINGERPRINT_KEY", "BETTER_AUTH_SECRET"] as const;
/** Folders and files the update never deletes. */
const KEEP = new Set(["node_modules", ".git", VERSION_FILE]);
/** The owner's own files in the app folder. They are put back after the new files are copied. */
const OWNER_FILES = [join("apps", "worker", ".dev.vars")];
const CONFIG_PATH = join("apps", "worker", "cloudflare.config.ts");

/** -1 if a is older than b, 1 if newer, 0 if the same. A pre-release is older than its release. */
export function compareVersions(a: string, b: string): number {
  const split = (value: string) => {
    const [core = "", pre] = value.split("-", 2);
    return { numbers: core.split(".").map(Number), pre };
  };
  const left = split(a);
  const right = split(b);
  for (let index = 0; index < 3; index++) {
    const diff = (left.numbers[index] ?? 0) - (right.numbers[index] ?? 0);
    if (diff !== 0) return diff < 0 ? -1 : 1;
  }
  if (left.pre === right.pre) return 0;
  if (left.pre === undefined) return 1;
  if (right.pre === undefined) return -1;
  return left.pre < right.pre ? -1 : 1;
}

/** The version in a site folder: the file written by setup and update, or else package.json. */
export async function installedVersion(appDir: string): Promise<string> {
  for (const read of [
    async () => (await readFile(join(appDir, VERSION_FILE), "utf8")).trim(),
    async () => {
      const parsed: unknown = JSON.parse(await readFile(join(appDir, "package.json"), "utf8"));
      return parsed && typeof parsed === "object" && "version" in parsed
        ? String(parsed.version)
        : "";
    },
  ]) {
    const found = await read().catch(() => "");
    if (VERSION.test(found) && found !== "0.0.0") return found;
  }
  throw new UpdateError(
    "This folder does not say which AltPress version it has. Run the command inside the folder that setup made.",
  );
}

/** Reads the site's own values back out of the config file that setup wrote. */
export function parseConfig(text: string): SiteConfig | null {
  const name = text.match(/worker: \{\s*name: "([^"]+)"/)?.[1];
  const siteUrl = text.match(/SITE_URL: bindings\.text\("([^"]+)"\)/)?.[1];
  const databaseId = text.match(/DB: bindings\.d1\(\{ id: "([^"]+)"/)?.[1];
  const kvId = text.match(/\bKV: bindings\.kv\(\{ id: "([^"]+)"/)?.[1];
  const bucket = text.match(/BUCKET: bindings\.r2\(\{ name: "([^"]+)"/)?.[1];
  return name && siteUrl && databaseId && kvId && bucket
    ? { name, siteUrl, databaseId, kvId, bucket }
    : null;
}

export interface UpdateOptions {
  /** The site folder (the folder that setup made). */
  appDir: string;
  /** Update to this version. The newest release if left out. */
  version?: string;
  /** The files come from a local folder (--from). Then the version order is not checked. */
  local?: boolean;
  /** Print the plan and change nothing. */
  dryRun: boolean;
  runner: Runner;
  fetch: Fetch;
  /** Downloads one release and unpacks it into a folder. */
  download: (version: string, dir: string) => Promise<void>;
  /** The newest release, for example "1.2.0". */
  latest: () => Promise<string>;
  /** Asks a yes or no question. Anything but yes is no. */
  confirm: (question: string) => Promise<boolean>;
  log: (line: string) => void;
}

const CHANGE_PREFIX = /^(feat|fix|chore|docs|test|ci|refactor|perf|build|style)(\([^)]*\))?!?:\s*/i;

/**
 * Turns the notes of one GitHub release into short plain lines. GitHub writes each change as
 * "* feat: text by @name in https://.../pull/1". The owner needs only "Text". A release whose notes
 * a person wrote by hand keeps its own lines.
 */
export function tidyNotes(body: string): string[] {
  const changes: string[] = [];
  const written: string[] = [];
  for (const raw of body.split("\n")) {
    const line = raw.trim();
    if (!line || line.startsWith("#") || line.startsWith("**Full Changelog**")) continue;
    const bullet = /^[*-]\s+(.*)$/.exec(line);
    if (!bullet) {
      written.push(line);
      continue;
    }
    const text = (bullet[1] ?? "")
      .replace(/\s+by @\S+ in https?:\/\/\S+$/, "")
      .replace(CHANGE_PREFIX, "")
      .trim();
    if (!text || /made their first contribution/.test(text) || /^version packages$/i.test(text))
      continue;
    changes.push(text.charAt(0).toUpperCase() + text.slice(1));
  }
  return changes.length > 0 ? changes : written;
}

/** The change notes of every release after `installed` up to `target`, oldest first. */
async function notesBetween(
  fetchFn: Fetch,
  installed: string,
  target: string,
): Promise<{ version: string; notes: string }[] | null> {
  const answer = await fetchFn(
    "https://api.github.com/repos/Synthetic-Brain-Company/altpress/releases?per_page=50",
    { headers: { accept: "application/vnd.github+json" } },
  ).catch(() => null);
  if (!answer?.ok) return null;
  const body: unknown = await answer.json().catch(() => null);
  if (!Array.isArray(body)) return null;
  const found: { version: string; notes: string }[] = [];
  for (const item of body) {
    if (!item || typeof item !== "object") continue;
    const tag = "tag_name" in item && typeof item.tag_name === "string" ? item.tag_name : "";
    const version = tag.replace(/^v/, "");
    if (!VERSION.test(version)) continue;
    if (compareVersions(version, installed) <= 0 || compareVersions(version, target) > 0) continue;
    const notes = "body" in item && typeof item.body === "string" ? item.body.trim() : "";
    found.push({ version, notes });
  }
  return found.sort((a, b) => compareVersions(a.version, b.version));
}

/**
 * Updates a site to a newer release. The owner says yes before anything changes. The steps are safe
 * to run again: if one fails, run the command again. Migrations only add things, so the old code
 * keeps working until the deploy.
 */
export async function runUpdate(options: UpdateOptions): Promise<void> {
  const { runner, log } = options;
  const workerDir = join(options.appDir, "apps", "worker");
  const cf = (args: string[], extra: RunOptions = {}): Promise<RunResult> =>
    runner.run(["pnpm", "exec", "cf", ...args], { cwd: workerDir, ...extra });

  async function must(step: string, result: Promise<RunResult>, hint: string): Promise<string> {
    const done = await result;
    if (done.code !== 0) {
      const reason = failureReason(done);
      throw new UpdateError(`${step} did not work.${reason ? ` It said: ${reason}` : ""} ${hint}`);
    }
    return `${done.stdout}\n${done.stderr}`;
  }

  const config = await readFile(join(options.appDir, CONFIG_PATH), "utf8").catch(() => null);
  if (config === null) {
    throw new UpdateError(
      "This does not look like an AltPress site folder. Run the command inside the folder that setup made.",
    );
  }
  const site = parseConfig(config);
  if (!site) {
    throw new UpdateError(
      "Could not read your site settings from apps/worker/cloudflare.config.ts. Nothing was changed. Ask for help.",
    );
  }

  const installed = await installedVersion(options.appDir);
  const wanted = (options.version ?? (await options.latest())).replace(/^v/, "");
  if (!VERSION.test(wanted))
    throw new UpdateError(`"${wanted}" is not a version number like 1.2.0.`);
  const order = options.local ? 1 : compareVersions(wanted, installed);
  if (order === 0) {
    log(`Your site is already on AltPress ${installed}. Nothing to do.`);
    return;
  }
  if (order < 0) {
    throw new UpdateError(
      `Your site is on ${installed}, which is newer than ${wanted}. The database cannot go back, so the update will not install an older version.`,
    );
  }

  log(`Your site is on AltPress ${installed}. The newest is ${wanted}.`);
  const notes = options.local ? [] : await notesBetween(options.fetch, installed, wanted);
  if (options.local) {
    log("This is a local copy, so there are no change notes.");
  } else if (notes === null) {
    log("Could not load the change notes. Read them on GitHub before you go on.");
  } else if (notes.length === 0) {
    log("There are no change notes for these versions.");
  } else {
    for (const { version, notes: text } of notes) {
      log("");
      log(`What is new in ${version}:`);
      const changes = tidyNotes(text);
      if (changes.length === 0) log("- No notes for this release.");
      for (const change of changes) log(`- ${change}`);
    }
    log("");
    log("Full notes: https://github.com/Synthetic-Brain-Company/altpress/releases");
  }

  const steps = [
    `Download AltPress ${wanted} and replace the app files in this folder. Your site settings and apps/worker/.dev.vars stay. A copy of your old config is kept as cloudflare.config.ts.old.`,
    "Install the app.",
    "Run the new database migrations. They only add things.",
    "Deploy the site. Your secret keys stay on the Worker.",
    "Check that the secret keys are still there.",
  ];
  if (options.dryRun) {
    log("\nDry run. Nothing will be changed. These are the steps:");
    for (const [index, line] of steps.entries()) log(`${index + 1}. ${line}`);
    return;
  }

  log("");
  log("Note: files you changed inside the app folder will be replaced.");
  if (!(await options.confirm(`Update to ${wanted} now? (yes/no) `))) {
    log("Stopped. Nothing was changed.");
    return;
  }

  // Download into a temporary folder first, so a failed download changes nothing.
  const fresh = await mkdtemp(join(tmpdir(), "altpress-update-"));
  try {
    log(`Downloading AltPress ${wanted}...`);
    try {
      await options.download(wanted, fresh);
    } catch (problem) {
      throw new UpdateError(
        `${problem instanceof Error ? problem.message : "The download did not work."} Nothing was changed.`,
      );
    }
    await rm(join(fresh, ".altpress-download.tar.gz"), { force: true });
    const kept = new Map<string, string>();
    for (const path of OWNER_FILES) {
      const text = await readFile(join(options.appDir, path), "utf8").catch(() => null);
      if (text !== null) kept.set(path, text);
    }
    for (const entry of await readdir(options.appDir)) {
      if (!KEEP.has(entry)) await rm(join(options.appDir, entry), { recursive: true, force: true });
    }
    await cp(fresh, options.appDir, { recursive: true });
    for (const [path, text] of kept) await writeFile(join(options.appDir, path), text, "utf8");
    // The new release may need new settings, so the config is written again from the new
    // template with this site's own values. The old file is kept next to it.
    await writeFile(join(options.appDir, `${CONFIG_PATH}.old`), config, "utf8");
    await writeFile(join(options.appDir, CONFIG_PATH), renderConfig(site), "utf8");
  } finally {
    await rm(fresh, { recursive: true, force: true });
  }

  log("Installing the app (this takes a minute)...");
  await must(
    "Installing the app",
    runner.run(["pnpm", "install", "--frozen-lockfile"], { cwd: options.appDir }),
    "The files are replaced but the site is not updated. Run the command again.",
  );

  log("Running the database migrations...");
  await must(
    "The database migrations",
    cf([
      "d1",
      "migrations",
      "apply",
      site.databaseId,
      "--dir",
      join(options.appDir, "packages", "db", "migrations"),
    ]),
    "Your site still runs the old version, and migrations only add things, so it keeps working. Run the command again.",
  );

  log("Deploying the site...");
  await must(
    "The deploy",
    cf(["deploy"]),
    "The database is updated and your site still runs the old version. Run the command again.",
  );

  const saved = await cf(["workers", "secrets", "list", "--worker", site.name]);
  const missing = SECRET_NAMES.filter((secret) => !saved.stdout.includes(secret));
  if (saved.code !== 0 || missing.length > 0) {
    log(`Warning: these secrets are not on the Worker: ${missing.join(", ") || "unknown"}.`);
    log("Without them the site cannot sign anyone in. Ask for help.");
  }

  // The version is written last. If any step above stopped, the next run starts again from the top.
  await writeFile(join(options.appDir, VERSION_FILE), `${wanted}\n`, "utf8");
  log("");
  log(`Your site is now on AltPress ${wanted}.`);
}
