import { describe, expect, it } from "vitest";
import { endOfDay, lastUsedText, mcpAddress, SCOPES } from "./agent-keys";

const now = new Date("2026-12-17T12:00:00Z");
const ago = (ms: number) => new Date(now.getTime() - ms).toISOString();

describe("lastUsedText", () => {
  it("says Never for a key that was not used", () => {
    expect(lastUsedText(null, now)).toBe("Never");
  });

  it("uses short plain words", () => {
    expect(lastUsedText(ago(10_000), now)).toBe("Just now");
    expect(lastUsedText(ago(60_000), now)).toBe("1 minute ago");
    expect(lastUsedText(ago(5 * 60_000), now)).toBe("5 minutes ago");
    expect(lastUsedText(ago(3 * 3_600_000), now)).toBe("3 hours ago");
    expect(lastUsedText(ago(3 * 86_400_000), now)).toBe("3 days ago");
    expect(lastUsedText(ago(21 * 86_400_000), now)).toBe("3 weeks ago");
  });
});

describe("endOfDay", () => {
  it("gives the end of that day in UTC", () => {
    expect(endOfDay("2027-01-31")).toBe("2027-01-31T23:59:59.000Z");
  });

  it("gives no end date for an empty or odd value", () => {
    for (const value of ["", "tomorrow", "2027-13-40", "31/01/2027"])
      expect(endOfDay(value)).toBeNull();
  });
});

describe("mcpAddress", () => {
  it("uses the site domain", () => {
    expect(mcpAddress("kavyamenon.in")).toBe("https://kavyamenon.in/mcp");
  });
});

describe("SCOPES", () => {
  it("lists the nine scopes once each, and marks only publish and send as approval", () => {
    expect(new Set(SCOPES.map((s) => s.id)).size).toBe(9);
    expect(SCOPES.filter((s) => s.approval).map((s) => s.id)).toEqual([
      "publish:request",
      "send:request",
    ]);
  });
});
