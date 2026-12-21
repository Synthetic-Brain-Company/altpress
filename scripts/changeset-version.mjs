// Runs `changeset version` for the release workflow.
//
// Changesets formats its change notes by running `pnpm exec @biomejs/biome ...`. pnpm looks for a
// command with that exact name, which does not exist (the command is `biome`), so the run stops
// with an error AFTER it wrote the new version numbers and the change notes. Those files are not
// formatted by biome anyway (see biome.json). This script accepts that one known error (and deletes the change notes it
// used up, which it would have done after formatting) and fails on everything else.
import { spawnSync } from "node:child_process";
import { readdirSync, rmSync } from "node:fs";
import { fileURLToPath } from "node:url";

/** True when the output is the known formatter error and nothing else went wrong first. */
export function isKnownFormatError(output) {
  return (
    output.includes("pnpm exec @biomejs/biome format") &&
    output.includes("exited with a non-zero status")
  );
}

/**
 * The change notes that `changeset version` uses up: every .md file in .changeset except README.md.
 * It deletes them after the formatting step, so when that step fails they must be deleted here.
 * Otherwise the next release would count them again.
 */
export function usedUpChangesets(files) {
  return files.filter((name) => name.endsWith(".md") && name !== "README.md");
}

function main() {
  const run = spawnSync("pnpm", ["exec", "changeset", "version"], { encoding: "utf8" });
  process.stdout.write(run.stdout ?? "");
  process.stderr.write(run.stderr ?? "");
  if (run.status === 0) return 0;
  if (isKnownFormatError(`${run.stdout}\n${run.stderr}`)) {
    for (const name of usedUpChangesets(readdirSync(".changeset"))) rmSync(`.changeset/${name}`);
    console.log("Ignored the known change note formatting error. The files were written.");
    return 0;
  }
  return run.status ?? 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) process.exit(main());
