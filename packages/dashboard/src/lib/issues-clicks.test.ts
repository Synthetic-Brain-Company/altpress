import { describe, expect, it } from "vitest";
import { clickNote } from "./issues";

describe("clickNote", () => {
  it("says nothing before the email is sent, or when the list had no numbers", () => {
    expect(clickNote({ status: "queued", clicks: { counted: 3, filtered: 0 } })).toBeNull();
    expect(clickNote({ status: "sending", clicks: { counted: 3, filtered: 0 } })).toBeNull();
    expect(clickNote({ status: "sent" })).toBeNull();
  });

  it("says plainly when nothing was clicked", () => {
    expect(clickNote({ status: "sent", clicks: { counted: 0, filtered: 0 } })).toBe(
      "No link clicks yet",
    );
  });

  it("counts clicks, with one and many in the right words", () => {
    expect(clickNote({ status: "sent", clicks: { counted: 1, filtered: 0 } })).toBe("1 link click");
    expect(clickNote({ status: "sent", clicks: { counted: 1234, filtered: 0 } })).toBe(
      "1,234 link clicks",
    );
  });

  it("names the clicks that look like a mail scanner, so the number is not trusted too far", () => {
    expect(clickNote({ status: "sent", clicks: { counted: 4, filtered: 9 } })).toBe(
      "4 link clicks, and 9 more that look like a mail scanner",
    );
    expect(clickNote({ status: "sent", clicks: { counted: 0, filtered: 2 } })).toBe(
      "0 link clicks, and 2 more that look like a mail scanner",
    );
  });
});
