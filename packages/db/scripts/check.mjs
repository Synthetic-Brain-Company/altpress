// `pnpm db:check`: the schema in src/schema.ts must match the migration files.
// 1. drizzle-kit checks that the migration history is consistent.
// 2. It then tries to generate a new migration into a temporary copy. If it would write
//    anything, someone changed the schema without running `pnpm db:generate`.
// drizzle-kit exits with 0 even when it fails, so this script passes only when drizzle-kit
// says "No schema changes". Any other answer is a failure.
import { execFileSync } from "node:child_process";
import { cpSync, readdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const packageDir = join(dirname(fileURLToPath(import.meta.url)), "..");
const migrationsDir = join(packageDir, "migrations");
// drizzle-kit puts "./" in front of the output folder, so it must be a relative path.
const TEMP_DIR_NAME = ".db-check-tmp";
const tempDir = join(packageDir, TEMP_DIR_NAME);

function kit(args) {
  return execFileSync("pnpm", ["exec", "drizzle-kit", ...args], {
    cwd: packageDir,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
}

function sqlFiles(dir) {
  return readdirSync(dir).filter((name) => name.endsWith(".sql"));
}

function fail(message) {
  console.error(message);
  process.exit(1);
}

try {
  const output = kit(["check"]);
  if (/error|conflict|collision/i.test(output)) fail(`The migration history is not consistent:\n${output}`);
} catch (error) {
  fail(`The migration history is not consistent:\n${error.stdout ?? ""}${error.stderr ?? ""}`);
}

rmSync(tempDir, { recursive: true, force: true });
let problem = "";
try {
  cpSync(migrationsDir, tempDir, { recursive: true });
  const before = sqlFiles(tempDir).length;
  const output = kit(["generate", "--dialect", "sqlite", "--schema", "./src/schema.ts", "--out", TEMP_DIR_NAME]);
  if (sqlFiles(tempDir).length !== before) {
    problem =
      "The schema in packages/db/src/schema.ts does not match the migrations.\n" +
      "Run `pnpm db:generate`, read the new SQL, and commit it with the schema change.";
  } else if (!/No schema changes/i.test(output)) {
    problem = `db:check could not tell if the schema matches. drizzle-kit said:\n${output}`;
  }
} catch (error) {
  problem = `db:check could not run drizzle-kit:\n${error.stdout ?? ""}${error.stderr ?? error.message}`;
} finally {
  rmSync(tempDir, { recursive: true, force: true });
}
if (problem) fail(problem);

console.log(`The schema matches the migrations (${sqlFiles(migrationsDir).length} migration file).`);
