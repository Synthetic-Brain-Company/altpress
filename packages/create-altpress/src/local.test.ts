import { mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Runner } from "./cf.ts";
import { renderConfig } from "./config.ts";
import type { Fetch } from "./download.ts";
import { copyLocal, localVersion } from "./local.ts";
import { runUpdate, VERSION_FILE } from "./update.ts";

let root: string;
let source: string;
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "altpress-local-"));
  source = join(root, "source");
  await mkdir(join(source, "packages", "create-altpress"), { recursive: true });
  await writeFile(
    join(source, "packages", "create-altpress", "package.json"),
    JSON.stringify({ name: "create-altpress", version: "0.4.2" }),
  );
  await mkdir(join(source, "apps", "worker"), { recursive: true });
  await writeFile(join(source, "apps", "worker", "cloudflare.config.ts"), "template");
  await writeFile(join(source, "apps", "worker", ".dev.vars"), "MASTER_KEY=owner-secret");
  await mkdir(join(source, "node_modules", "left-pad"), { recursive: true });
  await writeFile(join(source, "node_modules", "left-pad", "index.js"), "x");
  await mkdir(join(source, "packages", "core", "node_modules", "dep"), { recursive: true });
  await writeFile(join(source, "packages", "core", "node_modules", "dep", "a.js"), "x");
  await writeFile(join(source, "packages", "core", "index.ts"), "export {}");
  await mkdir(join(source, ".git"), { recursive: true });
  await writeFile(join(source, ".git", "HEAD"), "ref");
});
afterEach(() => rm(root, { recursive: true, force: true }));

const exists = (path: string) =>
  stat(path).then(
    () => true,
    () => false,
  );

describe("localVersion", () => {
  it("is the setup command's version plus -local", async () => {
    expect(await localVersion(source)).toBe("0.4.2-local");
  });

  it("says plainly when the folder is not an AltPress copy", async () => {
    await expect(localVersion(root)).rejects.toThrow("is not an AltPress copy");
  });
});

describe("copyLocal", () => {
  it("copies the app but not node_modules (at any depth), .git or .dev.vars", async () => {
    const target = join(root, "site");
    await copyLocal(source, target);
    expect(await readFile(join(target, "apps", "worker", "cloudflare.config.ts"), "utf8")).toBe(
      "template",
    );
    expect(await readFile(join(target, "packages", "core", "index.ts"), "utf8")).toBe("export {}");
    expect(await exists(join(target, "node_modules"))).toBe(false);
    expect(await exists(join(target, "packages", "core", "node_modules"))).toBe(false);
    expect(await exists(join(target, ".git"))).toBe(false);
    expect(await exists(join(target, "apps", "worker", ".dev.vars"))).toBe(false);
    expect((await readdir(join(target, "apps", "worker"))).sort()).toEqual([
      "cloudflare.config.ts",
    ]);
  });

  it("does not touch the source folder", async () => {
    await copyLocal(source, join(root, "site"));
    expect(await readFile(join(source, "apps", "worker", ".dev.vars"), "utf8")).toBe(
      "MASTER_KEY=owner-secret",
    );
  });

  it("refuses a target inside the source or the same folder", async () => {
    await expect(copyLocal(source, join(source, "site"))).rejects.toThrow("inside the folder");
    await expect(copyLocal(source, source)).rejects.toThrow("inside the folder");
  });

  it("accepts a target next to the source with a similar name", async () => {
    await copyLocal(source, join(root, "source-site"));
    expect(await exists(join(root, "source-site", "packages", "core", "index.ts"))).toBe(true);
  });
});

describe("update with a local copy", () => {
  const site = {
    name: "altpress-test",
    siteUrl: "https://example.test",
    databaseId: "11111111-2222-3333-4444-555555555555",
    kvId: "0123456789abcdef0123456789abcdef",
    bucket: "altpress-test",
  };
  const noFetch: Fetch = async () => {
    throw new Error("a local update must not use the network");
  };

  it("installs the local copy even when the version name is the same or older", async () => {
    const appDir = join(root, "mysite");
    await mkdir(join(appDir, "apps", "worker"), { recursive: true });
    await writeFile(join(appDir, "apps", "worker", "cloudflare.config.ts"), renderConfig(site));
    await writeFile(join(appDir, "apps", "worker", ".dev.vars"), "MINE=1");
    // A newer release is installed than the local copy's number.
    await writeFile(join(appDir, VERSION_FILE), "9.0.0\n");
    const calls: string[] = [];
    const runner: Runner = {
      async run(args) {
        calls.push(args.join(" "));
        return {
          code: 0,
          stdout: "MASTER_KEY FINGERPRINT_KEY BETTER_AUTH_SECRET",
          stderr: "",
        };
      },
    };
    const log: string[] = [];
    await runUpdate({
      appDir,
      version: await localVersion(source),
      local: true,
      dryRun: false,
      runner,
      fetch: noFetch,
      download: (_version, dir) => copyLocal(source, dir),
      latest: async () => {
        throw new Error("not used");
      },
      confirm: async () => true,
      log: (line) => log.push(line),
    });
    expect((await readFile(join(appDir, VERSION_FILE), "utf8")).trim()).toBe("0.4.2-local");
    expect(await readFile(join(appDir, "packages", "core", "index.ts"), "utf8")).toBe("export {}");
    expect(await readFile(join(appDir, "apps", "worker", ".dev.vars"), "utf8")).toBe("MINE=1");
    expect(await exists(join(appDir, "node_modules"))).toBe(false);
    expect(calls.some((line) => line.includes("deploy"))).toBe(true);
    expect(log.join("\n")).toContain("local copy");
  });

  it("an update without --from still refuses an older version", async () => {
    const appDir = join(root, "mysite2");
    await mkdir(join(appDir, "apps", "worker"), { recursive: true });
    await writeFile(join(appDir, "apps", "worker", "cloudflare.config.ts"), renderConfig(site));
    await writeFile(join(appDir, VERSION_FILE), "9.0.0\n");
    const runner: Runner = { run: async () => ({ code: 0, stdout: "", stderr: "" }) };
    await expect(
      runUpdate({
        appDir,
        version: "0.4.2",
        dryRun: false,
        runner,
        fetch: noFetch,
        download: async () => {},
        latest: async () => "0.4.2",
        confirm: async () => true,
        log: () => {},
      }),
    ).rejects.toThrow("newer than");
  });
});
