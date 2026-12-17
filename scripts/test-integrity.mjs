// Fails a PR that skips, deletes or loosens tests, lowers a limit, or changes a workflow file,
// unless a human put the approval label on the PR (docs/DEPLOYMENT.md, "test integrity").
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";

export const APPROVAL_LABEL = "approved-test-change";

const TEST_FILE = /\.(test|spec)\.[cm]?[jt]sx?$|^tests\//;
const SKIP = /\b(it|test|describe)\.(skip|only|todo)\s*\(|\bx(it|describe)\s*\(/;
const STRICT_TESTS = /^tests\/(access|approval|privacy)\//;
const LIMIT_CONFIG =
  /(^|\/)(\.size-limit\.json|biome\.jsonc?|(vitest|playwright)(\.[a-z]+)?\.config\.[cm]?[jt]s)$/;
const WORKFLOW = /^\.github\/workflows\//;

/** Blanks out quoted text, so a skip call written inside a string is not counted. */
function withoutStrings(line) {
  return line.replace(/(["'`])(?:\\.|(?!\1).)*\1/g, '""');
}

/** Reads `git diff -U0` text into one entry per file. */
export function parseDiff(text) {
  const files = [];
  let current = null;
  for (const line of text.split("\n")) {
    if (line.startsWith("diff --git ")) {
      const match = line.match(/ b\/(.+)$/);
      current = { path: match ? match[1] : "", deleted: false, added: [], removed: [] };
      files.push(current);
    } else if (!current) {
    } else if (line.startsWith("deleted file mode")) current.deleted = true;
    else if (line.startsWith("+++") || line.startsWith("---")) continue;
    else if (line.startsWith("+")) current.added.push(line.slice(1));
    else if (line.startsWith("-")) current.removed.push(line.slice(1));
  }
  return files;
}

export function findProblems(files, labels) {
  const problems = [];
  for (const file of files) {
    const isTest = TEST_FILE.test(file.path);
    if (isTest && file.deleted) problems.push(`${file.path}: test file deleted`);
    if (isTest && file.added.some((l) => SKIP.test(withoutStrings(l))))
      problems.push(`${file.path}: test skipped, focused or marked todo`);
    if (STRICT_TESTS.test(file.path) && !file.deleted && file.removed.length > 0) {
      problems.push(`${file.path}: lines removed from an access, approval or privacy test`);
    }
    if (LIMIT_CONFIG.test(file.path) && file.removed.length > 0) {
      problems.push(`${file.path}: a limit, lint rule or test setting was changed`);
    }
    if (WORKFLOW.test(file.path)) problems.push(`${file.path}: workflow file changed`);
  }
  return { problems, ok: problems.length === 0 || labels.includes(APPROVAL_LABEL) };
}

function main() {
  const base = process.argv[2];
  if (!base) throw new Error("Usage: node scripts/test-integrity.mjs <base-ref>");
  const labels = JSON.parse(process.env.PR_LABELS ?? "[]");
  const diff = execFileSync("git", ["diff", "-U0", `${base}...HEAD`], {
    encoding: "utf8",
    maxBuffer: 256 * 1024 * 1024,
  });
  const { problems, ok } = findProblems(parseDiff(diff), labels);
  for (const p of problems) console.log(`${ok ? "approved" : "problem"}: ${p}`);
  if (!ok) {
    console.error(
      `\nFix these, or ask Mridu to add the "${APPROVAL_LABEL}" label. Only a human adds it.`,
    );
    process.exit(1);
  }
  console.log(
    problems.length
      ? `Approved by the "${APPROVAL_LABEL}" label.`
      : "No test, limit or workflow problems found.",
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
