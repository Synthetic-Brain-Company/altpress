import { describe, expect, it } from "vitest";
import { sourceLabel } from "./subscribers";

describe("sourceLabel", () => {
  it("names the places a list can come from", () => {
    expect(sourceLabel("substack")).toBe("Imported from Substack");
    expect(sourceLabel("csv")).toBe("Imported from a CSV file");
  });
});
