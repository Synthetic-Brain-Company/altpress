import { describe, expect, it } from "vitest";
import { failureReason, spawnPlan } from "./cf.ts";

describe("spawnPlan", () => {
  it("starts a command directly on Linux and Mac", () => {
    expect(spawnPlan("pnpm", ["install", "a b"], "linux")).toEqual({
      command: "pnpm",
      args: ["install", "a b"],
      shell: false,
    });
    expect(spawnPlan("pnpm", ["x"], "darwin").shell).toBe(false);
  });

  it("gives the Windows shell one line of text, so pnpm.cmd can be found", () => {
    const plan = spawnPlan("pnpm", ["install", "--frozen-lockfile"], "win32");
    expect(plan).toEqual({ command: "pnpm install --frozen-lockfile", args: [], shell: true });
  });

  it("puts an argument with a space or a shell character in quotes on Windows", () => {
    const plan = spawnPlan("tar", ["a b", "x&y", 'say "hi"', "C:\\Users\\me\\site"], "win32");
    expect(plan.command).toBe('tar "a b" "x&y" "say ""hi""" C:\\Users\\me\\site');
  });
});

describe("failureReason", () => {
  it("starts at the first line that says error, from stdout or stderr", () => {
    expect(failureReason({ stdout: "out", stderr: "\n Error: no permission \n second\n" })).toBe(
      "Error: no permission second",
    );
    expect(failureReason({ stdout: "only out", stderr: "  " })).toBe("only out");
    expect(failureReason({ stdout: "", stderr: "" })).toBe("");
  });

  it("skips the progress lines before the error (a real deploy failure)", () => {
    const stdout = [
      "├  Build",
      "|  Delegating to astro build",
      "*  Build complete",
      "|  Total Upload: 4616.98 KiB",
      "┌ APIError",
      "│ [10057] cannot inherit bindings: no previous version exists [code: 10057]",
      "│ 400 Bad Request",
      "└",
    ].join("\n");
    expect(failureReason({ stdout, stderr: "" })).toBe(
      "┌ APIError │ [10057] cannot inherit bindings: no previous version exists [code: 10057] │ 400 Bad Request └",
    );
  });

  it("keeps 14 lines and about 1,500 characters from the error; with no error line, the last 4 lines", () => {
    expect(failureReason({ stdout: "", stderr: "a\nb\nc\nd\ne\nf" })).toBe("c d e f");
    expect(failureReason({ stdout: "", stderr: "x".repeat(2000) }).length).toBe(1503);
    const many = ["error", ...Array.from({ length: 20 }, (_, i) => String(i + 1))].join("\n");
    expect(failureReason({ stdout: "", stderr: many })).toBe("error 1 2 3 4 5 6 7 8 9 10 11 12 13");
  });
});
