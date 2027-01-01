import { spawn } from "node:child_process";

export interface RunResult {
  code: number;
  stdout: string;
  stderr: string;
}

export interface RunOptions {
  /** Extra environment for this command only. Secrets go here, never in the arguments. */
  env?: Record<string, string>;
  cwd?: string;
  /** Show the command's own output and let it ask questions (for `cf login`). */
  inherit?: boolean;
}

/** Runs one command. Tests give the setup a fake one, so no real Cloudflare account is used. */
export interface Runner {
  run(args: string[], options?: RunOptions): Promise<RunResult>;
}

const SAFE_ARGUMENT = /^[\w@%+=:,./\\-]+$/;

/**
 * How to start one command. On Windows, `pnpm` is a script file (`pnpm.cmd`), and Node can start
 * it only through the shell. The shell gets one line of text, with any argument that has a space
 * or a special character in double quotes.
 */
export function spawnPlan(
  command: string,
  args: string[],
  platform: string = process.platform,
): { command: string; args: string[]; shell: boolean } {
  if (platform !== "win32") return { command, args, shell: false };
  const quote = (value: string) =>
    SAFE_ARGUMENT.test(value) ? value : `"${value.replace(/"/g, '""')}"`;
  return { command: [command, ...args].map(quote).join(" "), args: [], shell: true };
}

/** A failed command shows at most this many lines and characters. The reason can come late (D-154). */
const REASON_LINES = 14;
const REASON_CHARS = 1500;

/**
 * What a failed command said. The real reason comes after the progress lines, so the text starts at
 * the first line that says "error", and goes on for a few more lines: Cloudflare puts the cause of
 * a half-done deploy after a heading. Without such a line, it is the last 4 lines.
 */
export function failureReason(result: { stdout: string; stderr: string }): string {
  const lines = `${result.stdout}\n${result.stderr}`
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const first = lines.findIndex((line) => /error/i.test(line));
  const chosen = (first >= 0 ? lines.slice(first, first + REASON_LINES) : lines.slice(-4)).join(
    " ",
  );
  return chosen.length > REASON_CHARS ? `${chosen.slice(0, REASON_CHARS)}...` : chosen;
}

export const nodeRunner: Runner = {
  run(args, options = {}) {
    const [command, ...rest] = args;
    if (!command) return Promise.reject(new Error("No command to run."));
    const plan = spawnPlan(command, rest);
    return new Promise((resolve, reject) => {
      const child = spawn(plan.command, plan.args, {
        shell: plan.shell,
        cwd: options.cwd,
        env: { ...process.env, ...options.env },
        stdio: options.inherit ? "inherit" : ["ignore", "pipe", "pipe"],
      });
      let stdout = "";
      let stderr = "";
      child.stdout?.on("data", (chunk: Buffer) => {
        stdout += chunk.toString();
      });
      child.stderr?.on("data", (chunk: Buffer) => {
        stderr += chunk.toString();
      });
      child.on("error", reject);
      child.on("close", (code) => resolve({ code: code ?? 1, stdout, stderr }));
    });
  },
};

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
const KV_ID = /^[0-9a-f]{32}$/i;

function findKey(value: unknown, keys: string[]): string | undefined {
  if (!value || typeof value !== "object") return undefined;
  for (const [key, inner] of Object.entries(value)) {
    if (keys.includes(key) && typeof inner === "string") return inner;
  }
  for (const inner of Object.values(value)) {
    const found = findKey(inner, keys);
    if (found) return found;
  }
  return undefined;
}

function parseJson(text: string): unknown {
  const start = text.indexOf("{");
  if (start < 0) return undefined;
  try {
    return JSON.parse(text.slice(start));
  } catch {
    return undefined;
  }
}

/** The ID of a new D1 database, from the output of `cf d1 create`. */
export function parseDatabaseId(output: string): string | undefined {
  const fromJson = findKey(parseJson(output), ["uuid", "id"]);
  if (fromJson && UUID.test(fromJson)) return fromJson;
  return output.match(UUID)?.[0];
}

/** The ID of a new KV namespace, from the output of `cf kv namespaces create`. */
export function parseKvId(output: string): string | undefined {
  const fromJson = findKey(parseJson(output), ["id"]);
  if (fromJson && KV_ID.test(fromJson)) return fromJson;
  return output.match(/\b[0-9a-f]{32}\b/i)?.[0];
}

/** The `workers.dev` address in the output of a deploy. */
export function parseWorkersDevUrl(output: string): string | undefined {
  return output.match(/https:\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)*\.workers\.dev/i)?.[0];
}
