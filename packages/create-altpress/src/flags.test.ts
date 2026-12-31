import { describe, expect, it } from "vitest";
import { parseFlags } from "./flags.ts";

describe("parseFlags", () => {
  it("has no --from by default", () => {
    expect(parseFlags([])).toEqual({ dryRun: false, dir: "." });
  });

  it("reads --from with a folder, next to the site folder", () => {
    expect(parseFlags(["--from", "../altpress", "mysite"])).toMatchObject({
      from: "../altpress",
      dir: "mysite",
    });
  });

  it("reads a Windows path after --from", () => {
    expect(parseFlags(["--from", "C:\\Users\\me\\altpress"]).from).toBe("C:\\Users\\me\\altpress");
  });

  it("needs a folder after --from", () => {
    expect(() => parseFlags(["--from"])).toThrow("--from needs a folder");
    expect(() => parseFlags(["--from", "--dry-run"])).toThrow("--from needs a folder");
  });

  it("does not allow --from and --version together", () => {
    expect(() => parseFlags(["--from", "x", "--version", "1.0.0"])).toThrow("not both");
  });

  it("still refuses unknown options and names --from in the help", () => {
    expect(() => parseFlags(["--nope"])).toThrow("--from <folder>");
  });
});
