import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { Runner } from "./cf.ts";
import { runSetup } from "./setup.ts";

describe("a failed Cloudflare step", () => {
  it("shows what Cloudflare said", async () => {
    const dir = await mkdtemp(join(tmpdir(), "altpress-fail-"));
    try {
      const runner: Runner = {
        async run(args) {
          const text = args.join(" ");
          if (text.includes("whoami"))
            return { code: 0, stdout: '{"authenticated":true}', stderr: "" };
          if (text.includes("d1 create")) {
            return { code: 1, stdout: "", stderr: "Error: Authentication error [code: 10000]" };
          }
          return { code: 0, stdout: "{}", stderr: "" };
        },
      };
      await expect(
        runSetup(
          {
            siteName: "Test",
            ownerName: "Tester",
            ownerEmail: "t@example.com",
            region: "apac",
            siteUrl: "",
          },
          { appDir: dir, dryRun: false, runner, log: () => {}, now: () => 1 },
        ),
      ).rejects.toThrow(
        /Creating the database did not work\. Cloudflare said: Error: Authentication error/,
      );
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
