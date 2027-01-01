import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { failureReason, type Runner, type RunResult } from "./cf.ts";
import { runSetup, type SetupAnswers } from "./setup.ts";

// A first deploy that is only half done (the real failure on 1 Jan 2027: the Worker was made, then
// Cloudflare refused the cron trigger). The owner must see the whole reason, and the command must
// remove the Worker too, or the next run stops on the Worker that is still there.

const DB_ID = "11111111-2222-3333-4444-555555555555";
const KV_ID = "0123456789abcdef0123456789abcdef";
const NAME = "altpress-small-print";
const answers: SetupAnswers = {
  siteName: "Small Print",
  ownerName: "Kavya Menon",
  ownerEmail: "kavya@example.test",
  region: "apac",
  siteUrl: "https://example.test",
};

// What `cf deploy` printed: a box, with the reason after the fourth line.
const HALF_DEPLOY = [
  "|  Total Upload: 4616.98 KiB",
  "┌ Error",
  "│ Trigger configuration for the Worker was only partially updated:",
  "│",
  "│   Cron schedules:",
  "│     the account has too many cron triggers [code: 10000]",
  "│",
  "│ Fix it, then deploy again.",
  "└",
].join("\n");

/** A fake runner. The Worker is in `workers list` only after a deploy ran, like on Cloudflare. */
function fakeRunner(replies: Record<string, Partial<RunResult>> = {}) {
  const calls: string[] = [];
  let deployed = false;
  const runner: Runner = {
    async run(args) {
      const key = args.slice(3).join(" ");
      calls.push(key);
      if (key.startsWith("deploy")) deployed = true;
      const defaults: Record<string, Partial<RunResult>> = {
        "whoami --json": { stdout: JSON.stringify({ authenticated: true, tokenValid: true }) },
        "d1 create": { stdout: JSON.stringify({ result: { uuid: DB_ID } }) },
        "kv namespaces create": { stdout: JSON.stringify({ result: { id: KV_ID } }) },
        "workers list": { stdout: deployed ? `[{"name":"${NAME}"}]` : "[]" },
      };
      const all = { ...defaults, ...replies };
      const match = Object.keys(all)
        .filter((prefix) => key.startsWith(prefix))
        .sort((a, b) => b.length - a.length)[0];
      return { code: 0, stdout: "", stderr: "", ...(match ? all[match] : {}) };
    },
  };
  return { runner, calls };
}

let appDir: string;
beforeEach(async () => {
  appDir = await mkdtemp(join(tmpdir(), "altpress-half-"));
  await mkdir(join(appDir, "apps", "worker"), { recursive: true });
});
afterEach(() => rm(appDir, { recursive: true, force: true }));

const run = (runner: Runner) =>
  runSetup(answers, {
    appDir,
    dryRun: false,
    runner,
    log: () => {},
    now: () => 1_800_000_000_000,
    secrets: { MASTER_KEY: "m", FINGERPRINT_KEY: "f", BETTER_AUTH_SECRET: "b" },
  });

describe("what the owner is told about a failed deploy", () => {
  it("keeps the reason that comes after the first four lines of the box", () => {
    const reason = failureReason({ stdout: HALF_DEPLOY, stderr: "" });
    expect(reason).toContain("the account has too many cron triggers [code: 10000]");
    expect(reason).toContain("Fix it, then deploy again.");
  });

  it("shows that reason in the setup error", async () => {
    const { runner } = fakeRunner({ deploy: { code: 1, stdout: HALF_DEPLOY } });
    const problem = await run(runner).catch((error: Error) => error);
    expect(String(problem)).toContain("the account has too many cron triggers [code: 10000]");
  });
});

describe("a first deploy that failed after the Worker was made", () => {
  it("removes the Worker first, then the bucket, the KV namespace and the database", async () => {
    const { runner, calls } = fakeRunner({ deploy: { code: 1, stdout: HALF_DEPLOY } });
    const problem = await run(runner).catch((error: Error) => error);
    expect(calls.filter((call) => /delete/.test(call))).toEqual([
      `workers delete ${NAME} --force`,
      `r2 buckets delete ${NAME}`,
      `kv namespaces delete ${KV_ID}`,
      `d1 delete ${DB_ID}`,
    ]);
    expect(String(problem)).toContain("were removed, so you can run the command again");
  });

  it("does not try to delete a Worker that was never made", async () => {
    const { runner, calls } = fakeRunner({
      deploy: { code: 1, stdout: "Error: the build failed" },
      "workers list": { stdout: "[]" },
    });
    const problem = await run(runner).catch((error: Error) => error);
    expect(calls.some((call) => call.startsWith("workers delete"))).toBe(false);
    expect(String(problem)).toContain("were removed");
  });

  it("does not delete a Worker when the failure came before any deploy", async () => {
    const { runner, calls } = fakeRunner({ "r2 buckets create": { code: 1, stderr: "Error: no" } });
    await run(runner).catch(() => undefined);
    expect(calls.some((call) => call.startsWith("workers delete"))).toBe(false);
  });

  it("says what Cloudflare answered when a removal fails, and what is left", async () => {
    const { runner } = fakeRunner({
      deploy: { code: 1, stdout: HALF_DEPLOY },
      "workers delete": { code: 1, stderr: "Error: the Worker is locked [code: 10013]" },
    });
    const problem = await run(runner).catch((error: Error) => error);
    expect(String(problem)).toContain("Removing the Worker did not work");
    expect(String(problem)).toContain("the Worker is locked [code: 10013]");
    expect(String(problem)).not.toContain("were removed");
  });
});
