import { describe, expect, it } from "vitest";
import { isKnownFormatError, usedUpChangesets } from "./changeset-version.mjs";

const KNOWN =
  "Error: The command `pnpm exec @biomejs/biome format --write --no-errors-on-unmatched /x/CHANGELOG.md` exited with a non-zero status (254)";

describe("isKnownFormatError", () => {
  it("accepts the known formatter error", () => {
    expect(isKnownFormatError(KNOWN)).toBe(true);
  });

  it("refuses any other error", () => {
    expect(isKnownFormatError("Error: No changesets found")).toBe(false);
    expect(
      isKnownFormatError("Error: The command `git status` exited with a non-zero status"),
    ).toBe(false);
    expect(isKnownFormatError("")).toBe(false);
  });

  it("refuses an error that names the formatter but is not the exit error", () => {
    expect(
      isKnownFormatError("Could not start `pnpm exec @biomejs/biome format`: no disk space"),
    ).toBe(false);
  });

  it("refuses a different formatter command", () => {
    expect(isKnownFormatError(KNOWN.replace("@biomejs/biome", "prettier"))).toBe(false);
  });
});

describe("usedUpChangesets", () => {
  it("lists the change notes and never the README, the config or other files", () => {
    expect(
      usedUpChangesets(["README.md", "config.json", "first-release.md", "other.md", "notes.txt"]),
    ).toEqual(["first-release.md", "other.md"]);
  });
});
