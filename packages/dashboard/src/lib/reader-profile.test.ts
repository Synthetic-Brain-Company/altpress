import { describe, expect, it } from "vitest";
import { timelineText } from "./subscribers";

describe("timelineText", () => {
  it("says each event in plain words", () => {
    expect(timelineText("asked")).toBe("Asked to join");
    expect(timelineText("reminded")).toBe("Was sent one reminder to confirm");
    expect(timelineText("confirmed")).toBe("Confirmed the address");
    expect(timelineText("insights_agreed")).toBe("Agreed to reading insights");
    expect(timelineText("insights_withdrawn")).toBe("Took back the reading insights choice");
  });
});
