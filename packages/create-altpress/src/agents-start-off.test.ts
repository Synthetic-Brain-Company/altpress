import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AGENTS_START_OFF, agentsStartOffStatement } from "./agents-start-off.ts";
import type { Runner, RunResult } from "./cf.ts";
import { inlineParams, runSetup, type SetupAnswers } from "./setup.ts";

describe("what a new site saves for the helper agents (D-148)", () => {
  it("pauses both agents, leaves the kill switch off, and keeps the 5 dollar cap", () => {
    expect(JSON.parse(AGENTS_START_OFF)).toEqual({
      allPaused: false,
      agents: {
        research: { paused: true, monthlyCapCents: 500 },
        newsletter: { paused: true, monthlyCapCents: 500 },
      },
    });
  });

  it("is SQL with no double quote and no percent sign, the way the Windows command line needs", () => {
    const { sql, params } = agentsStartOffStatement(1_800_000_000_000);
    const text = inlineParams(sql, params);
    expect(text).not.toMatch(/["%?]/);
  });

  it("writes the same value into a real settings table, and a second run keeps the first row", () => {
    const db = new DatabaseSync(":memory:");
    db.exec(
      "CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at INTEGER NOT NULL)",
    );
    const { sql, params } = agentsStartOffStatement(1_800_000_000_000);
    db.exec(inlineParams(sql, params));
    const row = db
      .prepare("SELECT value, updated_at FROM settings WHERE key = 'agents.controls'")
      .get();
    expect(row?.value).toBe(AGENTS_START_OFF);
    expect(row?.updated_at).toBe(1_800_000_000_000);
    // The owner switched an agent on later. Running the statement again must not undo that.
    db.exec("UPDATE settings SET value = 'owner-choice' WHERE key = 'agents.controls'");
    db.exec(inlineParams(sql, params));
    expect(db.prepare("SELECT value FROM settings").get()?.value).toBe("owner-choice");
    db.close();
  });
});

describe("setup saves it", () => {
  let appDir: string;
  beforeEach(async () => {
    appDir = await mkdtemp(join(tmpdir(), "altpress-agents-"));
    await mkdir(join(appDir, "apps", "worker"), { recursive: true });
  });
  afterEach(() => rm(appDir, { recursive: true, force: true }));

  const answers: SetupAnswers = {
    siteName: "Small Print",
    ownerName: "Kavya Menon",
    ownerEmail: "kavya@example.test",
    region: "apac",
    siteUrl: "https://example.test",
  };
  const DB_ID = "11111111-2222-3333-4444-555555555555";

  function runner(failAgents = false) {
    const queries: string[] = [];
    const run: Runner = {
      async run(args) {
        const key = args.slice(3).join(" ");
        let reply: Partial<RunResult> = {};
        if (key.startsWith("whoami --json"))
          reply = { stdout: '{"authenticated":true,"tokenValid":true}' };
        if (key.startsWith("d1 create")) reply = { stdout: `database_id = "${DB_ID}"\n${DB_ID}` };
        if (key.startsWith("kv namespaces create"))
          reply = { stdout: 'id = "0123456789abcdef0123456789abcdef"' };
        if (key.startsWith("workers secrets list"))
          reply = { stdout: "MASTER_KEY FINGERPRINT_KEY BETTER_AUTH_SECRET" };
        if (key.startsWith("d1 query")) {
          const sql = args[args.indexOf("--sql") + 1] ?? "";
          queries.push(sql);
          if (failAgents && sql.includes("agents.controls")) reply = { code: 1, stderr: "boom" };
        }
        return { code: 0, stdout: "", stderr: "", ...reply };
      },
    };
    return { run, queries };
  }
  const options = (run: Runner) => ({
    appDir,
    dryRun: false,
    runner: run,
    log: () => {},
    now: () => 1_800_000_000_000,
  });

  it("sends the statement after the owner exists, once, and the plan says so", async () => {
    const { run, queries } = runner();
    await runSetup(answers, options(run));
    const at = queries.findIndex((sql) => sql.includes("agents.controls"));
    expect(queries.filter((sql) => sql.includes("agents.controls"))).toHaveLength(1);
    expect(at).toBe(queries.length - 1);
    expect(queries.findIndex((sql) => sql.includes("INTO user"))).toBeLessThan(at);
  });

  it("says plainly what to do when it cannot be saved", async () => {
    const { run } = runner(true);
    await expect(runSetup(answers, options(run))).rejects.toThrow(
      /helper agents.*pause them|Switching the helper agents off/s,
    );
  });
});
