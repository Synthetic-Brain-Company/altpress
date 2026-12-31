// Licence check (docs/DEPLOYMENT.md): every dependency works with AGPL-3.0,
// and MIT packages (sdk, theme-kit, theme-margin, theme-concrete) import no AGPL package (CLAUDE.md > Hard rules 8).
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

// Licences that can be combined with AGPL-3.0. Anything else needs Mridu to look at it first.
// MPL-2.0 and LGPL-3.0-or-later are allowed for tools that run in development only
// (axe-core, lightningcss, sharp's image libraries). Approved in PR #2.
// OFL-1.1 is for the Inter and Mukta fonts (fonts only, no code). Approved by Mridu in PR 6.
// MIT-0 is MIT without the notice rule (postal-mime, used by the Agents SDK). Approved by Mridu in PR 22.
const ALLOWED = new Set([
  "MIT",
  "MIT-0",
  "ISC",
  "0BSD",
  "BSD-2-Clause",
  "BSD-3-Clause",
  "Apache-2.0",
  "CC0-1.0",
  "CC-BY-4.0",
  "OFL-1.1",
  "Unlicense",
  "BlueOak-1.0.0",
  "Python-2.0",
  "MPL-2.0",
  "LGPL-3.0-or-later",
  "LGPL-3.0-only",
  "AGPL-3.0-only",
  "AGPL-3.0-or-later",
]);

const MIT_PACKAGES = [
  "packages/sdk",
  "packages/theme-kit",
  "packages/theme-margin",
  "packages/theme-concrete",
];
const MIT_OK_IMPORTS = new Set([
  "@altpress/sdk",
  "@altpress/theme-kit",
  "@altpress/theme-margin",
  "@altpress/theme-concrete",
]);

/** Allowed when every AND part has at least one allowed OR choice. */
export function isAllowedLicence(expression) {
  const text = String(expression ?? "")
    .replace(/[()]/g, " ")
    .trim();
  if (!text) return false;
  return text
    .split(/\s+AND\s+/)
    .every((part) => part.split(/\s+OR\s+/).some((id) => ALLOWED.has(id.trim())));
}

export function findBadImports(source) {
  const found = [];
  const pattern = /(?:from\s*|import\s*\(\s*|require\s*\(\s*)["'](@altpress\/[\w-]+)["']/g;
  for (const match of source.matchAll(pattern)) {
    if (!MIT_OK_IMPORTS.has(match[1])) found.push(match[1]);
  }
  return found;
}

function* sourceFiles(dir) {
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name === "dist") continue;
    const path = join(dir, name);
    if (statSync(path).isDirectory()) yield* sourceFiles(path);
    else if (/\.[cm]?[jt]sx?$/.test(name)) yield path;
  }
}

function main() {
  const failures = [];

  const listing = JSON.parse(
    execFileSync("pnpm", ["licenses", "list", "--json"], {
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
    }),
  );
  for (const [licence, packages] of Object.entries(listing)) {
    if (isAllowedLicence(licence)) continue;
    const names = packages.map((p) => `${p.name}@${p.versions?.[0] ?? "?"}`).join(", ");
    failures.push(`licence "${licence}" is not on the allowed list: ${names}`);
  }

  for (const dir of MIT_PACKAGES) {
    for (const file of sourceFiles(dir)) {
      for (const name of findBadImports(readFileSync(file, "utf8"))) {
        failures.push(`${file} imports ${name}. MIT packages cannot import AGPL packages.`);
      }
    }
  }

  if (failures.length) {
    for (const f of failures) console.error(`problem: ${f}`);
    process.exit(1);
  }
  console.log(
    "All dependency licences work with AGPL-3.0, and MIT packages import no AGPL package.",
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
