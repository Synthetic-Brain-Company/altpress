import { mkdir, mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Runner, RunOptions, RunResult } from "./cf.ts";
import { describePlan, runSetup, type SetupAnswers, type SetupOptions } from "./setup.ts";

const DB_ID = "11111111-2222-3333-4444-555555555555";
const KV_ID = "0123456789abcdef0123456789abcdef";
const SECRETS = {
  MASTER_KEY: "master-key-value-for-tests-only",
  FINGERPRINT_KEY: "fingerprint-key-value-for-tests-only",
  BETTER_AUTH_SECRET: "auth-secret-value-for-tests-only",
};

const answers: SetupAnswers = {
  siteName: "Small Print",
  ownerName: "Kavya Menon",
  ownerEmail: "kavya@example.test",
  region: "apac",
  siteUrl: "https://example.test",
};

interface Call {
  args: string[];
  options: RunOptions;
  /** What was in the file named by --secrets-file at the moment the command ran. */
  secretsFile?: { path: string; content: string; mode: number };
}

/** A fake runner. `replies` maps the start of a command to its answer. Nothing real is run. */
function fakeRunner(replies: Record<string, Partial<RunResult>> = {}) {
  const calls: Call[] = [];
  const defaults: Record<string, string> = {
    "whoami --json": JSON.stringify({ authenticated: true, tokenValid: true }),
    "d1 create": JSON.stringify({ result: { uuid: DB_ID } }),
    "kv namespaces create": JSON.stringify({ result: { id: KV_ID } }),
    "workers secrets list": "MASTER_KEY FINGERPRINT_KEY BETTER_AUTH_SECRET",
    deploy: "Deployed to https://small-print.example.workers.dev",
  };
  const runner: Runner = {
    async run(args, options = {}) {
      const call: Call = { args, options };
      const flag = args.indexOf("--secrets-file");
      const path = flag >= 0 ? args[flag + 1] : undefined;
      if (path) {
        call.secretsFile = {
          path,
          content: await readFile(path, "utf8"),
          mode: (await stat(path)).mode,
        };
      }
      calls.push(call);
      const key = args.slice(3).join(" ");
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
const logged: string[] = [];

beforeEach(async () => {
  appDir = await mkdtemp(join(tmpdir(), "altpress-setup-"));
  await mkdir(join(appDir, "apps", "worker"), { recursive: true });
  logged.length = 0;
});
afterEach(() => rm(appDir, { recursive: true, force: true }));

const options = (runner: Runner, extra: Partial<SetupOptions> = {}): SetupOptions => ({
  appDir,
  dryRun: false,
  runner,
  log: (line) => logged.push(line),
  now: () => 1_800_000_000_000,
  secrets: SECRETS,
  ...extra,
});

const commands = (calls: Call[]) =>
  calls.map((call) =>
    call.args
      .slice(3)
      .join(" ")
      .replace(/--secrets-file \S+/, "--secrets-file FILE"),
  );

describe("runSetup", () => {
  it("runs the steps in order", async () => {
    const { runner, calls } = fakeRunner();
    await runSetup(answers, options(runner));
    const steps = commands(calls).map((text) => text.split(" ").slice(0, 3).join(" "));
    expect(steps.filter(Boolean)).toEqual([
      "whoami --json",
      "d1 list --name",
      "kv namespaces list",
      "r2 buckets list",
      "workers list --per-page",
      "d1 create --name",
      "kv namespaces create",
      "r2 buckets create",
      "d1 migrations apply",
      "deploy --secrets-file FILE",
      "workers secrets list",
      `d1 query ${DB_ID}`,
      `d1 query ${DB_ID}`,
      `d1 query ${DB_ID}`,
      `d1 query ${DB_ID}`,
    ]);
    expect(calls[0]?.args.slice(0, 2)).toEqual(["pnpm", "install"]);
  });

  it("signs in only when Cloudflare says nobody is signed in", async () => {
    const signedOut = fakeRunner({ "whoami --json": { code: 1 } });
    await expect(runSetup(answers, options(signedOut.runner))).rejects.toThrow(/did not work/);
    const login = signedOut.calls.find((call) => call.args[3] === "auth");
    expect(login?.args.slice(3)).toEqual(["auth", "login"]);
    expect(login?.options.inherit).toBe(true);

    const signedIn = fakeRunner();
    await runSetup(answers, options(signedIn.runner));
    expect(signedIn.calls.some((call) => call.args[3] === "auth")).toBe(false);
  });

  it("keeps secrets out of every command line and out of the config file", async () => {
    const { runner, calls } = fakeRunner();
    await runSetup(answers, options(runner));
    for (const value of Object.values(SECRETS)) {
      for (const call of calls) expect(call.args.join(" ")).not.toContain(value);
      expect(
        await readFile(join(appDir, "apps", "worker", "cloudflare.config.ts"), "utf8"),
      ).not.toContain(value);
      expect(logged.join("\n")).not.toContain(value);
    }
  });

  it("gives the secrets only to the deploy, in a short-lived file that is then removed", async () => {
    const { runner, calls } = fakeRunner();
    await runSetup(answers, options(runner));
    const withFile = calls.filter((call) => call.secretsFile);
    // The site has an address, so there is one deploy. The file holds all three secrets.
    expect(withFile.map((call) => call.args.slice(3, 5))).toEqual([["deploy", "--secrets-file"]]);
    const file = withFile[0]?.secretsFile;
    expect(JSON.parse(file?.content ?? "{}")).toEqual(SECRETS);
    if (process.platform !== "win32") expect((file?.mode ?? 0) & 0o777).toBe(0o600);
    // No secret in the environment of any command.
    expect(calls.some((call) => call.options.env?.MASTER_KEY)).toBe(false);
    // The file is gone when setup is done.
    await expect(stat(file?.path ?? "")).rejects.toThrow();
  });

  it("removes the secrets file even when the deploy fails", async () => {
    const { runner, calls } = fakeRunner({ deploy: { code: 1, stderr: "Error: boom" } });
    await expect(runSetup(answers, options(runner))).rejects.toThrow(
      /Cloudflare said: Error: boom/,
    );
    const path = calls.find((call) => call.secretsFile)?.secretsFile?.path ?? "";
    expect(path).not.toBe("");
    await expect(stat(path)).rejects.toThrow();
  });

  it("deploys twice, with the secrets both times, when the site has no address yet", async () => {
    const { runner, calls } = fakeRunner();
    await runSetup({ ...answers, siteUrl: "" }, options(runner));
    const deploys = calls.filter((call) => call.args[3] === "deploy");
    expect(deploys).toHaveLength(2);
    for (const call of deploys)
      expect(JSON.parse(call.secretsFile?.content ?? "{}")).toEqual(SECRETS);
  });

  it("writes the config with the new IDs and the site address", async () => {
    const { runner } = fakeRunner();
    await runSetup(answers, options(runner));
    const config = await readFile(join(appDir, "apps", "worker", "cloudflare.config.ts"), "utf8");
    expect(config).toContain(DB_ID);
    expect(config).toContain(KV_ID);
    // The OAuth library for connected apps looks for a binding named OAUTH_KV.
    expect(config).toContain(`OAUTH_KV: bindings.kv({ id: "${KV_ID}" })`);
    expect(config).toContain('"https://example.test"');
    expect(config).toContain('"altpress-small-print"');
  });

  it("uses the workers.dev address and deploys again when there is no domain", async () => {
    const { runner, calls } = fakeRunner();
    await runSetup({ ...answers, siteUrl: "" }, options(runner));
    expect(commands(calls).filter((text) => text.startsWith("deploy"))).toHaveLength(2);
    const config = await readFile(join(appDir, "apps", "worker", "cloudflare.config.ts"), "utf8");
    expect(config).toContain("https://small-print.example.workers.dev");
    expect(logged.join("\n")).toContain(
      "Dashboard: https://small-print.example.workers.dev/admin/",
    );
  });

  it("creates the owner, the agent switches and the sample flag with four queries that have no double quotes", async () => {
    const { runner, calls } = fakeRunner();
    await runSetup(answers, options(runner));
    const queries = calls.filter((call) => call.args[3] === "d1" && call.args[4] === "query");
    expect(queries).toHaveLength(4);
    for (const query of queries) {
      const sql = query.args[query.args.indexOf("--sql") + 1] ?? "";
      expect(sql).not.toContain('"');
      expect(sql).not.toContain("?");
      expect(query.args).not.toContain("--batch");
    }
    expect(queries[0]?.args.join(" ")).toContain("'kavya@example.test'");
    expect(queries[1]?.args.join(" ")).toContain("char(34)");
    expect(queries[2]?.args.join(" ")).toContain("samples.pending");
    expect(queries[3]?.args.join(" ")).toContain("agents.controls");
  });

  it("prints the first sign-in link once, at the end", async () => {
    const { runner } = fakeRunner();
    await runSetup(answers, options(runner));
    const links = logged.filter((line) => line.includes("/auth/magic-link/verify?token="));
    expect(links).toHaveLength(1);
    expect(links[0]).toContain("https://example.test/auth/magic-link/verify");
    expect(logged.at(-1)).toContain("Resend");
  });

  it("warns when the secrets are not on the Worker", async () => {
    const { runner } = fakeRunner({ "workers secrets list": { stdout: "MASTER_KEY" } });
    await runSetup(answers, options(runner));
    expect(logged.join("\n")).toContain("FINGERPRINT_KEY, BETTER_AUTH_SECRET");
  });

  it("stops at the first problem and says what to do", async () => {
    const { runner, calls } = fakeRunner({ "d1 create": { code: 1 } });
    await expect(runSetup(answers, options(runner))).rejects.toThrow(
      /Creating the database did not work.*another site name/,
    );
    expect(commands(calls).some((text) => text.startsWith("kv namespaces create"))).toBe(false);
    expect(commands(calls).some((text) => text === "deploy")).toBe(false);
  });

  it("stops when a new database has no ID in the answer", async () => {
    const { runner } = fakeRunner({ "d1 create": { stdout: "created" } });
    await expect(runSetup(answers, options(runner))).rejects.toThrow(/ID is not in the answer/);
  });

  it("does not deploy if the migrations fail", async () => {
    const { runner, calls } = fakeRunner({ "d1 migrations apply": { code: 1 } });
    await expect(runSetup(answers, options(runner))).rejects.toThrow(/migrations did not work/);
    expect(commands(calls).some((text) => text === "deploy")).toBe(false);
  });

  it("runs nothing on a dry run", async () => {
    const { runner, calls } = fakeRunner();
    await runSetup(answers, options(runner, { dryRun: true }));
    expect(calls).toHaveLength(0);
    expect(logged.length).toBe(describePlan(answers).length + 1);
    expect(logged.join("\n")).not.toContain("magic-link");
  });
});
