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
  it("shows the first lines of what the command said, from stderr first", () => {
    expect(failureReason({ stdout: "out", stderr: "\n Error: no permission \n second\n" })).toBe(
      "Error: no permission second",
    );
    expect(failureReason({ stdout: "only out", stderr: "  " })).toBe("only out");
    expect(failureReason({ stdout: "", stderr: "" })).toBe("");
  });

  it("keeps only 4 lines and about 300 characters", () => {
    expect(failureReason({ stdout: "", stderr: "a\nb\nc\nd\ne\nf" })).toBe("a b c d");
    expect(failureReason({ stdout: "", stderr: "x".repeat(500) }).length).toBe(303);
  });
});
