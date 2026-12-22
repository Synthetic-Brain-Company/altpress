import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { Runner } from "./cf.ts";

const REPO = "Synthetic-Brain-Company/altpress";

export type Fetch = (
  url: string,
  init?: { headers?: Record<string, string> },
) => Promise<{
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
  arrayBuffer(): Promise<ArrayBuffer>;
}>;

const VERSION = /^v?\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;

/** The newest release, for example "1.2.0". */
export async function latestVersion(fetchFn: Fetch): Promise<string> {
  const answer = await fetchFn(`https://api.github.com/repos/${REPO}/releases/latest`, {
    headers: { accept: "application/vnd.github+json" },
  });
  if (!answer.ok) {
    throw new Error(
      `Could not find the newest AltPress release (error ${answer.status}). Check your internet and try again.`,
    );
  }
  const body = await answer.json();
  const tag =
    body && typeof body === "object" && "tag_name" in body && typeof body.tag_name === "string"
      ? body.tag_name
      : "";
  if (!VERSION.test(tag)) throw new Error("The newest release has a version name we do not know.");
  return tag.replace(/^v/, "");
}

/** Downloads one release and unpacks it into `targetDir`. */
export async function downloadRelease(
  version: string,
  targetDir: string,
  fetchFn: Fetch,
  runner: Runner,
): Promise<void> {
  const clean = version.replace(/^v/, "");
  if (!VERSION.test(clean)) throw new Error(`"${version}" is not a version number like 1.2.0.`);
  const answer = await fetchFn(`https://github.com/${REPO}/archive/refs/tags/v${clean}.tar.gz`);
  if (!answer.ok) {
    throw new Error(
      `Could not download AltPress ${clean} (error ${answer.status}). Check the version and try again.`,
    );
  }
  await mkdir(targetDir, { recursive: true });
  const archiveName = ".altpress-download.tar.gz";
  await writeFile(join(targetDir, archiveName), new Uint8Array(await answer.arrayBuffer()));
  // Run inside the folder with short paths. On Windows, GNU tar reads "C:\..." as a remote computer.
  const unpacked = await runner.run(["tar", "-xzf", archiveName, "--strip-components=1"], {
    cwd: targetDir,
  });
  if (unpacked.code !== 0) {
    const reason = unpacked.stderr.trim().split("\n")[0] ?? "";
    throw new Error(
      `Could not unpack the download. Make sure the \`tar\` program is installed.${reason ? ` (${reason})` : ""}`,
    );
  }
}
