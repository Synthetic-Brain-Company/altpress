import { describe, expect, it } from "vitest";
import { progressPercent, stepStates, WIZARD_STEPS } from "./setup-wizard";

describe("stepStates", () => {
  it("marks earlier steps done, the current one, and later ones to do", () => {
    expect(stepStates(2, new Set())).toEqual(["done", "done", "current", "todo", "todo"]);
  });

  it("marks a skipped step as skipped, not done", () => {
    expect(stepStates(3, new Set([1]))).toEqual(["done", "skipped", "done", "current", "todo"]);
  });

  it("has nothing done on the first step", () => {
    expect(stepStates(0, new Set())).toEqual(["current", "todo", "todo", "todo", "todo"]);
  });
});

describe("progressPercent", () => {
  it("fills the bar to the current step", () => {
    expect(progressPercent(0)).toBe(20);
    expect(progressPercent(2)).toBe(60);
    expect(progressPercent(WIZARD_STEPS.length - 1)).toBe(100);
  });
});

describe("WIZARD_STEPS", () => {
  it("has five steps, each with a one-sentence reason", () => {
    expect(WIZARD_STEPS).toHaveLength(5);
    for (const step of WIZARD_STEPS) {
      expect(step.why.trim().endsWith(".")).toBe(true);
      expect(step.why).not.toContain("—");
    }
  });
});
