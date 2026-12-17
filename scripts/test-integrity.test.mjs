import { describe, expect, it } from "vitest";
import { APPROVAL_LABEL, findProblems, parseDiff } from "./test-integrity.mjs";

const edit = (path, removed = [], added = []) =>
  [
    `diff --git a/${path} b/${path}`,
    `--- a/${path}`,
    `+++ b/${path}`,
    "@@ -1 +1 @@",
    ...removed.map((l) => `-${l}`),
    ...added.map((l) => `+${l}`),
  ].join("\n");
const create = (path, added) =>
  [
    `diff --git a/${path} b/${path}`,
    "new file mode 100644",
    "--- /dev/null",
    `+++ b/${path}`,
    "@@ -0,0 +1 @@",
    ...added.map((l) => `+${l}`),
  ].join("\n");
const remove = (path, removed) =>
  [
    `diff --git a/${path} b/${path}`,
    "deleted file mode 100644",
    `--- a/${path}`,
    "+++ /dev/null",
    "@@ -1 +0,0 @@",
    ...removed.map((l) => `-${l}`),
  ].join("\n");

const run = (text, labels = []) => findProblems(parseDiff(text), labels);

describe("test integrity check", () => {
  it("passes a normal change", () => {
    expect(run(edit("packages/ids/src/index.ts", ["a"], ["b"])).problems).toEqual([]);
  });

  it("passes a new test", () => {
    const text = create("packages/ids/src/new.test.ts", ['it("works", () => {});']);
    expect(run(text).problems).toEqual([]);
  });

  it("fails when a test is skipped, focused or marked todo", () => {
    for (const line of [
      'it.skip("x", () => {});',
      'describe.only("x", () => {});',
      'test.todo("x");',
      'xit("x", () => {});',
    ]) {
      const result = run(edit("packages/ids/src/index.test.ts", [], [line]));
      expect(result.problems.length, line).toBeGreaterThan(0);
      expect(result.ok, line).toBe(false);
    }
  });

  it("ignores skip text that is only inside a string", () => {
    const line = "for (const l of ['it.skip(\"x\", () => {});']) {}";
    expect(run(edit("scripts/example.test.mjs", [], [line])).problems).toEqual([]);
  });

  it("fails when a test file is deleted", () => {
    const result = run(remove("tests/access/matrix.test.ts", ["x"]));
    expect(result.ok).toBe(false);
  });

  it("fails when a line is removed from an access, approval or privacy test", () => {
    for (const dir of ["access", "approval", "privacy"]) {
      const result = run(edit(`tests/${dir}/a.test.ts`, ["expect(a).toBe(1);"], []));
      expect(result.ok, dir).toBe(false);
    }
  });

  it("allows adding lines to an access test", () => {
    const result = run(edit("tests/access/a.test.ts", [], ["expect(a).toBe(1);"]));
    expect(result.ok).toBe(true);
  });

  it("fails when a limit or lint or test config loses a line", () => {
    for (const file of [
      ".size-limit.json",
      "vitest.config.ts",
      "playwright.config.ts",
      "biome.json",
    ]) {
      expect(run(edit(file, ['"limit": "2 KB"'], ['"limit": "9 KB"'])).ok, file).toBe(false);
    }
  });

  it("fails on any change to a workflow file", () => {
    expect(run(edit(".github/workflows/ci.yml", [], ["x"])).ok).toBe(false);
    expect(run(create(".github/workflows/new.yml", ["x"])).ok).toBe(false);
  });

  it("passes when the approval label is on the PR, and still lists the problems", () => {
    const result = run(edit(".github/workflows/ci.yml", [], ["x"]), [APPROVAL_LABEL]);
    expect(result.ok).toBe(true);
    expect(result.problems.length).toBeGreaterThan(0);
  });

  it("ignores other labels", () => {
    expect(run(edit(".github/workflows/ci.yml", [], ["x"]), ["bug"]).ok).toBe(false);
  });
});
