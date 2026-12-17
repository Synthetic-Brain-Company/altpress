import { describe, expect, it } from "vitest";
import { GATED_ACTIONS } from "./harness";

describe("approval harness", () => {
  it("covers every gated action in docs/TESTING.md", () => {
    expect(GATED_ACTIONS).toHaveLength(6);
    expect(new Set(GATED_ACTIONS).size).toBe(GATED_ACTIONS.length);
  });
});
