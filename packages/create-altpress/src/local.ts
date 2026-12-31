import { cp, mkdir, readFile } from "node:fs/promises";
import { basename, isAbsolute, join, relative, resolve } from "node:path";

/** Never copied from a local folder: installed packages, git history and the owner's own secrets. */
const SKIP = new Set(["node_modules", ".git", ".dev.vars"]);

export class LocalSourceError extends Error {}

/** The version of the app in a local folder, from the setup command's own package.json, plus "-local". */
export async function localVersion(sourceDir: string): Promise<string> {
  const text = await readFile(
    join(sourceDir, "packages", "create-altpress", "package.json"),
    "utf8",
  ).catch(() => null);
  const parsed: unknown = text === null ? null : JSON.parse(text);
  const version =
    parsed && typeof parsed === "object" && "version" in parsed ? String(parsed.version) : "";
  if (!/^\d+\.\d+\.\d+$/.test(version)) {
    throw new LocalSourceError(
      `The folder ${sourceDir} is not an AltPress copy. Point --from at the folder that has packages/create-altpress in it.`,
    );
  }
  return `${version}-local`;
}

/**
 * Copies the app from a local folder into `targetDir`, in place of a download. The copy leaves out
 * node_modules, .git and .dev.vars at any depth. Names only are compared, so Windows paths work.
 */
export async function copyLocal(sourceDir: string, targetDir: string): Promise<void> {
  const from = resolve(sourceDir);
  const to = resolve(targetDir);
  const inside = relative(from, to);
  // Same folder, or a folder below it. On another Windows drive the path comes back absolute.
  if (inside === "" || (!inside.startsWith("..") && !isAbsolute(inside))) {
    throw new LocalSourceError(
      "The new site folder is inside the folder you copy from, or is the same folder. Pick a folder outside it.",
    );
  }
  await mkdir(to, { recursive: true });
  await cp(from, to, { recursive: true, filter: (source) => !SKIP.has(basename(source)) });
}
