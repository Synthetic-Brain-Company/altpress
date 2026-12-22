import { describe, expect, it } from "vitest";
import { spawnPlan } from "./cf.ts";

describe("spawnPlan", () => {
  it("starts a command directly on Linux and Mac", () => {
    expect(spawnPlan("pnpm", ["install", "a b"], "linux")).toEqual({
      command: "pnpm",
      args: ["install", "a b"],
      shell: false,
    });
    expect(spawnPlan("pnpm", ["x"], "darwin").shell).toBe(false);
  });

  it("uses the shell on Windows, so pnpm.cmd can be found", () => {
    const plan = spawnPlan("pnpm", ["install", "--frozen-lockfile"], "win32");
    expect(plan).toEqual({ command: "pnpm", args: ["install", "--frozen-lockfile"], shell: true });
  });

  it("puts an argument with a space or a shell character in quotes on Windows", () => {
    const plan = spawnPlan("tar", ["a b", "x&y", 'say "hi"', "C:\\Users\\me\\site"], "win32");
    expect(plan.args).toEqual(['"a b"', '"x&y"', '"say ""hi"""', "C:\\Users\\me\\site"]);
  });
});
