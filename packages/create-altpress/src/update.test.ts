import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Runner, RunOptions, RunResult } from "./cf.ts";
import { renderConfig } from "./config.ts";
import type { Fetch } from "./download.ts";
import {
  compareVersions,
  installedVersion,
  parseConfig,
  runUpdate,
  tidyNotes,
  type UpdateOptions,
  VERSION_FILE,
} from "./update.ts";

const site = {
  name: "altpress-small-print",
  siteUrl: "https://example.test",
  databaseId: "11111111-2222-3333-4444-555555555555",
  kvId: "0123456789abcdef0123456789abcdef",
  bucket: "altpress-small-print",
};

interface Call {
  args: string[];
  options: RunOptions;
}

function fakeRunner(replies: Record<string, Partial<RunResult>> = {}) {
  const calls: Call[] = [];
  const runner: Runner = {
    async run(args, options = {}) {
      calls.push({ args, options });
      const key =
        args[0] === "pnpm" && args[1] === "exec" ? args.slice(3).join(" ") : args.join(" ");
      const match = Object.keys(replies).find((prefix) => key.startsWith(prefix));
      const secrets = "MASTER_KEY FINGERPRINT_KEY BETTER_AUTH_SECRET";
      const reply = match
        ? replies[match]
        : key.startsWith("workers secrets list")
          ? { stdout: secrets }
          : {};
      return { code: 0, stdout: "", stderr: "", ...reply };
    },
  };
  return { runner, calls };
}

const RELEASES = [
  { tag_name: "v1.3.0", body: "Notes for 1.3.0" },
  { tag_name: "v1.2.0", body: "Notes for 1.2.0" },
  { tag_name: "v1.1.0", body: "Notes for 1.1.0. Run nothing extra." },
  { tag_name: "v1.0.0", body: "Notes for 1.0.0" },
  { tag_name: "v0.9.0", body: "Notes for 0.9.0" },
];

function fakeFetch(ok = true, body: unknown = RELEASES): Fetch {
  return async () => ({
    ok,
    status: ok ? 200 : 500,
    json: async () => body,
    arrayBuffer: async () => new ArrayBuffer(0),
  });
}

let dir: string;
const logged: string[] = [];
let downloads: string[];
let questions: string[];

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "altpress-update-test-"));
  logged.length = 0;
  downloads = [];
  questions = [];
  await mkdir(join(dir, "apps", "worker"), { recursive: true });
  await mkdir(join(dir, "node_modules", "x"), { recursive: true });
  await writeFile(join(dir, "node_modules", "x", "index.js"), "kept");
  await writeFile(join(dir, "apps", "worker", "cloudflare.config.ts"), renderConfig(site));
  await writeFile(join(dir, "apps", "worker", ".dev.vars"), "MASTER_KEY=mine");
  await writeFile(join(dir, "apps", "stale.txt"), "old file");
  await writeFile(join(dir, "package.json"), JSON.stringify({ version: "0.0.0" }));
  await writeFile(join(dir, VERSION_FILE), "1.0.0\n");
});
afterEach(() => rm(dir, { recursive: true, force: true }));

const exists = (path: string) =>
  stat(join(dir, path)).then(
    () => true,
    () => false,
  );
const read = (path: string) => readFile(join(dir, path), "utf8");

function options(runner: Runner, extra: Partial<UpdateOptions> = {}): UpdateOptions {
  return {
    appDir: dir,
    dryRun: false,
    runner,
    fetch: fakeFetch(),
    latest: async () => "1.1.0",
    confirm: async (question) => {
      questions.push(question);
      return true;
    },
    download: async (version, target) => {
      downloads.push(version);
      await mkdir(join(target, "apps", "worker"), { recursive: true });
      await writeFile(join(target, "apps", "new.txt"), `new ${version}`);
      await writeFile(join(target, "apps", "worker", "cloudflare.config.ts"), "placeholder");
      await writeFile(join(target, ".altpress-download.tar.gz"), "archive");
    },
    log: (line) => logged.push(line),
    ...extra,
  };
}

const steps = (calls: Call[]) =>
  calls.map((call) =>
    call.args[0] === "pnpm" && call.args[1] === "exec"
      ? call.args.slice(3, 6).join(" ")
      : call.args.slice(0, 2).join(" "),
  );

const GITHUB_NOTES = [
  "## What's Changed",
  "* feat: show setup steps with check marks, colour and a spinner by @someone in https://github.com/x/y/pull/144",
  "* fix(editor): post settings panel buttons by @someone in https://github.com/x/y/pull/145",
  "* chore: version packages by @someone in https://github.com/x/y/pull/146",
  "",
  "## New Contributors",
  "* @newperson made their first contribution in https://github.com/x/y/pull/150",
  "",
  "**Full Changelog**: https://github.com/x/y/compare/v0.2.3...v0.2.4",
].join("\n");

describe("tidyNotes", () => {
  it("turns GitHub's list into short plain lines", () => {
    expect(tidyNotes(GITHUB_NOTES)).toEqual([
      "Show setup steps with check marks, colour and a spinner",
      "Post settings panel buttons",
    ]);
  });

  it("keeps notes that a person wrote by hand", () => {
    expect(tidyNotes("Run nothing extra.\nThen deploy.")).toEqual([
      "Run nothing extra.",
      "Then deploy.",
    ]);
  });

  it("gives nothing for a release that holds only the version change", () => {
    expect(
      tidyNotes("## What's Changed\n* chore: version packages by @a in https://x/pull/1"),
    ).toEqual([]);
  });
});

describe("compareVersions", () => {
  it("orders versions by number, and a pre-release before its release", () => {
    expect(compareVersions("1.2.0", "1.10.0")).toBe(-1);
    expect(compareVersions("2.0.0", "1.99.99")).toBe(1);
    expect(compareVersions("1.0.0", "1.0.0")).toBe(0);
    expect(compareVersions("1.0.0-rc.1", "1.0.0")).toBe(-1);
    expect(compareVersions("1.0.0", "1.0.0-rc.1")).toBe(1);
    expect(compareVersions("1.0.0-rc.1", "1.0.0-rc.2")).toBe(-1);
  });
});

describe("parseConfig", () => {
  it("reads back what renderConfig wrote", () => {
    expect(parseConfig(renderConfig(site))).toEqual(site);
  });

  it("gives null when a value is missing", () => {
    expect(parseConfig("export default {}")).toBeNull();
    expect(parseConfig(renderConfig(site).replace(/DB: bindings\.d1/, "DB: other"))).toBeNull();
  });
});

describe("installedVersion", () => {
  it("reads the version file first, then package.json, and refuses 0.0.0", async () => {
    expect(await installedVersion(dir)).toBe("1.0.0");
    await rm(join(dir, VERSION_FILE));
    await expect(installedVersion(dir)).rejects.toThrow(/does not say which AltPress version/);
    await writeFile(join(dir, "package.json"), JSON.stringify({ version: "1.3.0" }));
    expect(await installedVersion(dir)).toBe("1.3.0");
  });
});

describe("runUpdate", () => {
  it("replaces the app files, keeps the owner's files, and runs the steps in order", async () => {
    const { runner, calls } = fakeRunner();
    await runUpdate(options(runner));
    expect(steps(calls)).toEqual([
      "pnpm install",
      "d1 migrations apply",
      "deploy",
      "workers secrets list",
    ]);
    expect(calls[0]?.args).toEqual(["pnpm", "install", "--frozen-lockfile"]);
    expect(calls[1]?.args).toContain(site.databaseId);
    expect(calls[1]?.args.join(" ")).toContain(join(dir, "packages", "db", "migrations"));
    expect(downloads).toEqual(["1.1.0"]);
    expect(await read("apps/new.txt")).toBe("new 1.1.0");
    expect(await exists("apps/stale.txt")).toBe(false);
    expect(await exists(".altpress-download.tar.gz")).toBe(false);
    expect(await read("apps/worker/.dev.vars")).toBe("MASTER_KEY=mine");
    expect(await read("node_modules/x/index.js")).toBe("kept");
    expect((await read(VERSION_FILE)).trim()).toBe("1.1.0");
    expect(logged.join("\n")).toContain("Your site is now on AltPress 1.1.0");
  });

  it("writes the config again from the new template, with this site's own values", async () => {
    const { runner } = fakeRunner();
    const before = renderConfig(site).replace("IMAGES: bindings.images(),\n", "");
    await writeFile(join(dir, "apps", "worker", "cloudflare.config.ts"), before);
    await runUpdate(options(runner));
    const config = await read("apps/worker/cloudflare.config.ts");
    expect(config).toBe(renderConfig(site));
    expect(config).toContain("IMAGES: bindings.images()");
    expect(await read("apps/worker/cloudflare.config.ts.old")).toBe(before);
  });

  it("sends no secrets to the deploy: they stay on the Worker", async () => {
    const { runner, calls } = fakeRunner();
    await runUpdate(options(runner));
    for (const call of calls) expect(call.options.env).toBeUndefined();
    const check = calls.find((call) => call.args.includes("secrets"));
    expect(check?.args).toContain(site.name);
  });

  it("shows the notes of the versions in between, oldest first, and not older ones", async () => {
    const { runner } = fakeRunner();
    await runUpdate(options(runner, { version: "v1.2.0" }));
    const text = logged.join("\n");
    expect(text).toContain("What is new in 1.1.0");
    expect(text).toContain("What is new in 1.2.0");
    expect(text.indexOf("1.1.0:")).toBeLessThan(text.indexOf("1.2.0:"));
    expect(text).not.toContain("Notes for 1.3.0");
    expect(text).not.toContain("Notes for 1.0.0");
    expect(text).not.toContain("Notes for 0.9.0");
  });

  it("shows each change as one short line, with no pull request links or names", async () => {
    const { runner } = fakeRunner();
    await runUpdate(
      options(runner, { fetch: fakeFetch(true, [{ tag_name: "v1.1.0", body: GITHUB_NOTES }]) }),
    );
    expect(logged).toContain("What is new in 1.1.0:");
    expect(logged).toContain("- Show setup steps with check marks, colour and a spinner");
    const text = logged.join("\n");
    expect(text).not.toContain("https://github.com/x/y/pull");
    expect(text).not.toContain("@someone");
    expect(text).not.toContain("Full Changelog");
    expect(text).not.toContain("version packages");
  });

  it("says so when a release has no change to show", async () => {
    const { runner } = fakeRunner();
    await runUpdate(
      options(runner, {
        fetch: fakeFetch(true, [{ tag_name: "v1.1.0", body: "## What's Changed" }]),
      }),
    );
    expect(logged).toContain("- No notes for this release.");
  });

  it("goes on, with a warning, when the notes cannot be loaded", async () => {
    const { runner } = fakeRunner();
    await runUpdate(options(runner, { fetch: fakeFetch(false) }));
    expect(logged.join("\n")).toContain("Could not load the change notes");
    expect((await read(VERSION_FILE)).trim()).toBe("1.1.0");
  });

  it("asks first, and a no changes nothing", async () => {
    const { runner, calls } = fakeRunner();
    await runUpdate(options(runner, { confirm: async () => false }));
    expect(calls).toEqual([]);
    expect(downloads).toEqual([]);
    expect(await exists("apps/stale.txt")).toBe(true);
    expect((await read(VERSION_FILE)).trim()).toBe("1.0.0");
    expect(logged.join("\n")).toContain("Nothing was changed");
  });

  it("asks before it changes anything, with the version in the question", async () => {
    const { runner } = fakeRunner();
    await runUpdate(options(runner));
    expect(questions).toHaveLength(1);
    expect(questions[0]).toContain("1.1.0");
  });

  it("shows the steps on a dry run and changes nothing, not even a download", async () => {
    const { runner, calls } = fakeRunner();
    await runUpdate(options(runner, { dryRun: true }));
    expect(calls).toEqual([]);
    expect(downloads).toEqual([]);
    expect(questions).toEqual([]);
    expect(await exists("apps/stale.txt")).toBe(true);
    expect(logged.join("\n")).toContain("Dry run");
    expect(logged.join("\n")).toContain("1. Download AltPress 1.1.0");
  });

  it("does nothing when the site is already on that version", async () => {
    const { runner, calls } = fakeRunner();
    await runUpdate(options(runner, { latest: async () => "1.0.0" }));
    expect(calls).toEqual([]);
    expect(downloads).toEqual([]);
    expect(logged.join("\n")).toContain("already on AltPress 1.0.0");
  });

  it("refuses an older version, because the database cannot go back", async () => {
    const { runner } = fakeRunner();
    await expect(runUpdate(options(runner, { version: "0.9.0" }))).rejects.toThrow(
      /database cannot go back/,
    );
    expect(downloads).toEqual([]);
  });

  it("refuses a version name that is not a number", async () => {
    const { runner } = fakeRunner();
    await expect(runUpdate(options(runner, { version: "main" }))).rejects.toThrow(
      /not a version number/,
    );
  });

  it("stops when the folder is not a site, or its config cannot be read, and changes nothing", async () => {
    const { runner, calls } = fakeRunner();
    await rm(join(dir, "apps", "worker", "cloudflare.config.ts"));
    await expect(runUpdate(options(runner))).rejects.toThrow(/does not look like an AltPress site/);
    await writeFile(join(dir, "apps", "worker", "cloudflare.config.ts"), "export default {};");
    await expect(runUpdate(options(runner))).rejects.toThrow(/Could not read your site settings/);
    expect(calls).toEqual([]);
    expect(downloads).toEqual([]);
    expect(await exists("apps/stale.txt")).toBe(true);
  });

  it("changes nothing when the download fails", async () => {
    const { runner, calls } = fakeRunner();
    await expect(
      runUpdate(
        options(runner, {
          download: async () => {
            throw new Error("Could not download AltPress 1.1.0 (error 404).");
          },
        }),
      ),
    ).rejects.toThrow(/error 404\). Nothing was changed/);
    expect(calls).toEqual([]);
    expect(await exists("apps/stale.txt")).toBe(true);
    expect((await read(VERSION_FILE)).trim()).toBe("1.0.0");
  });

  it("does not deploy when the migrations fail, and keeps the old version number", async () => {
    const { runner, calls } = fakeRunner({ "d1 migrations apply": { code: 1 } });
    await expect(runUpdate(options(runner))).rejects.toThrow(
      /migrations did not work.*still runs the old version.*Run the command again/,
    );
    expect(steps(calls)).not.toContain("deploy");
    expect((await read(VERSION_FILE)).trim()).toBe("1.0.0");
  });

  it("keeps the old version number when the deploy fails, so a second run starts again", async () => {
    const { runner } = fakeRunner({ deploy: { code: 1 } });
    await expect(runUpdate(options(runner))).rejects.toThrow(/deploy did not work/);
    expect((await read(VERSION_FILE)).trim()).toBe("1.0.0");
    const again = fakeRunner();
    await runUpdate(options(again.runner));
    expect((await read(VERSION_FILE)).trim()).toBe("1.1.0");
    expect(steps(again.calls)).toContain("deploy");
  });

  it("keeps the old version number when the install fails", async () => {
    const { runner, calls } = fakeRunner({ "pnpm install": { code: 1 } });
    await expect(runUpdate(options(runner))).rejects.toThrow(/Installing the app did not work/);
    expect(steps(calls)).toEqual(["pnpm install"]);
    expect((await read(VERSION_FILE)).trim()).toBe("1.0.0");
  });

  it("warns when a secret is missing from the Worker", async () => {
    const { runner } = fakeRunner({ "workers secrets list": { stdout: "MASTER_KEY" } });
    await runUpdate(options(runner));
    expect(logged.join("\n")).toContain("FINGERPRINT_KEY, BETTER_AUTH_SECRET");
  });
  it("never asks for sample content, so an existing site never gets samples (D-151)", async () => {
    const { runner, calls } = fakeRunner();
    await runUpdate(options(runner));
    // The only database step is the migrations. No query can save the `samples.pending` flag.
    expect(calls.some((call) => call.args.includes("query"))).toBe(false);
    expect(calls.some((call) => call.args.join(" ").includes("samples"))).toBe(false);
  });
});
