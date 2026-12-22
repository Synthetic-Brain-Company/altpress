import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Runner, RunResult } from "./cf.ts";
import { hasName, runSetup, type SetupAnswers } from "./setup.ts";

const DB_ID = "11111111-2222-3333-4444-555555555555";
const KV_ID = "0123456789abcdef0123456789abcdef";
const answers: SetupAnswers = {
  siteName: "Small Print",
  ownerName: "Kavya Menon",
  ownerEmail: "kavya@example.test",
  region: "apac",
  siteUrl: "https://example.test",
};
const NAME = "altpress-small-print";

/** A fake runner. `replies` maps the start of a command to its answer. Nothing real is run. */
function fakeRunner(replies: Record<string, Partial<RunResult>> = {}) {
  const calls: string[] = [];
  const defaults: Record<string, string> = {
    "whoami --json": JSON.stringify({ authenticated: true, tokenValid: true }),
    "d1 create": JSON.stringify({ result: { uuid: DB_ID } }),
    "kv namespaces create": JSON.stringify({ result: { id: KV_ID } }),
    "workers secrets list": "MASTER_KEY FINGERPRINT_KEY BETTER_AUTH_SECRET",
    deploy: "Deployed to https://small-print.example.workers.dev",
  };
  const runner: Runner = {
    async run(args) {
      const key = args.slice(3).join(" ");
      calls.push(key);
      const match = Object.keys({ ...defaults, ...replies })
        .filter((prefix) => key.startsWith(prefix))
        .sort((a, b) => b.length - a.length)[0];
      const reply = match ? (replies[match] ?? { stdout: defaults[match] }) : {};
      return { code: 0, stdout: "", stderr: "", ...reply };
    },
  };
  return { runner, calls };
}

let appDir: string;
beforeEach(async () => {
  appDir = await mkdtemp(join(tmpdir(), "altpress-preflight-"));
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

describe("hasName", () => {
  it("matches a whole name only", () => {
    expect(hasName(`{"name": "${NAME}"}`, NAME)).toBe(true);
    expect(hasName(`| ${NAME} |`, NAME)).toBe(true);
    expect(hasName(`{"name": "${NAME}-two"}`, NAME)).toBe(false);
    expect(hasName(`{"name": "old-${NAME}"}`, NAME)).toBe(false);
    expect(hasName("", NAME)).toBe(false);
  });
});

describe("names that are already taken", () => {
  for (const [list, label] of [
    ["d1 list", "a database"],
    ["kv namespaces list", "a KV namespace"],
    ["r2 buckets list", "a file bucket"],
    ["workers list", "a Worker"],
  ] as const) {
    it(`stops before it creates anything when ${label} has the name`, async () => {
      const { runner, calls } = fakeRunner({ [list]: { stdout: `[{"name":"${NAME}"}]` } });
      const problem = await run(runner).catch((error: Error) => error);
      expect(String(problem)).toContain(`already has ${label} named "${NAME}"`);
      expect(String(problem)).toContain("Nothing was created");
      expect(calls.some((call) => /create|deploy|delete/.test(call))).toBe(false);
    });
  }

  it("does not stop for a longer name that only starts the same", async () => {
    const { runner, calls } = fakeRunner({ "d1 list": { stdout: `[{"name":"${NAME}-two"}]` } });
    await run(runner);
    expect(calls.some((call) => call.startsWith("d1 create"))).toBe(true);
  });

  it("does not trust the output of a list command that failed", async () => {
    const { runner, calls } = fakeRunner({
      "d1 list": { code: 1, stdout: `[{"name":"${NAME}"}]`, stderr: "Error: no" },
    });
    await run(runner);
    expect(calls.some((call) => call.startsWith("d1 create"))).toBe(true);
  });

  it("goes on when a list command fails, because the create step still checks", async () => {
    const { runner, calls } = fakeRunner({ "workers list": { code: 1, stdout: "", stderr: "x" } });
    await run(runner);
    expect(calls.some((call) => call.startsWith("deploy"))).toBe(true);
  });
});

describe("a failure before the first deploy", () => {
  it("removes what this run made, newest first, and says so", async () => {
    const { runner, calls } = fakeRunner({
      "r2 buckets create": { code: 1, stderr: "Error: bucket limit reached" },
    });
    const problem = await run(runner).catch((error: Error) => error);
    expect(String(problem)).toContain("bucket limit reached");
    expect(String(problem)).toContain("were removed, so you can run the command again");
    const removing = calls.filter((call) => /delete/.test(call));
    expect(removing).toEqual([`kv namespaces delete ${KV_ID}`, `d1 delete ${DB_ID}`]);
  });

  it("removes all three when the deploy fails", async () => {
    const { runner, calls } = fakeRunner({ deploy: { code: 1, stderr: "Error: no" } });
    await expect(run(runner)).rejects.toThrow(/were removed/);
    expect(calls.filter((call) => /delete/.test(call))).toEqual([
      `r2 buckets delete ${NAME}`,
      `kv namespaces delete ${KV_ID}`,
      `d1 delete ${DB_ID}`,
    ]);
  });

  it("tells the owner what to delete by hand when removing fails", async () => {
    const { runner } = fakeRunner({
      "r2 buckets create": { code: 1, stderr: "Error: no" },
      "d1 delete": { code: 1, stderr: "Error: no" },
    });
    const problem = await run(runner).catch((error: Error) => error);
    expect(String(problem)).toContain("Removing the database did not work");
    expect(String(problem)).not.toContain("were removed");
  });

  it("keeps everything when the first deploy worked and a later step failed", async () => {
    const { runner, calls } = fakeRunner({
      "d1 query": { code: 1, stderr: "Error: no" },
    });
    await expect(run(runner)).rejects.toThrow(/nobody can sign in/);
    expect(calls.some((call) => /delete/.test(call))).toBe(false);
  });

  it("keeps everything when the second deploy fails, because the site is online", async () => {
    let deploys = 0;
    const { runner, calls } = fakeRunner();
    const failSecond: Runner = {
      async run(args, options) {
        if (args[3] === "deploy" && ++deploys === 2) {
          return { code: 1, stdout: "", stderr: "Error: no" };
        }
        return runner.run(args, options);
      },
    };
    const problem = await runSetup(
      { ...answers, siteUrl: "" },
      {
        appDir,
        dryRun: false,
        runner: failSecond,
        log: () => {},
        now: () => 1_800_000_000_000,
        secrets: { MASTER_KEY: "m", FINGERPRINT_KEY: "f", BETTER_AUTH_SECRET: "b" },
      },
    ).catch((error: Error) => error);
    expect(String(problem)).toContain("still has a temporary address");
    expect(String(problem)).not.toContain("were removed");
    expect(calls.some((call) => /delete/.test(call))).toBe(false);
  });
});
