import { describe, expect, it } from "vitest";
import {
  type IssueReport,
  linkRows,
  NOT_COUNTED_YET,
  reportNumbers,
  shortUrl,
} from "./issue-report";

function report(over: Partial<IssueReport> = {}): IssueReport {
  return {
    id: "iss_1",
    postId: "pst_1",
    postTitle: "Who pays for the press?",
    status: "sent",
    scheduledFor: null,
    sentAt: "2027-01-02T10:00:00.000Z",
    recipientCount: 1200,
    failure: "",
    createdAt: "2027-01-02T09:00:00.000Z",
    delivery: { delivered: 1180, bounced: 12, complained: 2 },
    clicks: { counted: 90, filtered: 30 },
    links: [],
    ...over,
  };
}

describe("reportNumbers", () => {
  it("leads with sent to, delivered, bounced, marked as spam and verified clicks", () => {
    expect(reportNumbers(report())).toEqual([
      { label: "Sent to", value: "1,200", note: "confirmed readers" },
      { label: "Delivered", value: "1,180", note: "Resend says these arrived" },
      { label: "Bounced", value: "12", note: "permanent failures" },
      { label: "Marked as spam", value: "2", note: "readers who reported it" },
      { label: "Verified clicks", value: "90", note: "30 more look like a mail scanner" },
    ]);
  });

  it("says 1 confirmed reader for one reader", () => {
    expect(reportNumbers(report({ recipientCount: 1 }))[0]?.note).toBe("confirmed reader");
  });

  it("gives no numbers for an email that has not been sent", () => {
    expect(reportNumbers(report({ status: "queued", sentAt: null, recipientCount: null }))).toEqual(
      [],
    );
    expect(reportNumbers(report({ status: "failed" }))).toEqual([]);
  });

  it("says Resend has not reported yet when every delivery number is 0", () => {
    const numbers = reportNumbers(
      report({ delivery: { delivered: 0, bounced: 0, complained: 0 } }),
    );
    expect(numbers[1]).toMatchObject({ value: "0", note: "No report from Resend yet" });
  });

  it("names no scanner clicks when there are none", () => {
    const numbers = reportNumbers(report({ clicks: { counted: 1, filtered: 0 } }));
    expect(numbers[4]).toEqual({ label: "Verified clicks", value: "1", note: "link click" });
  });
});

describe("shortUrl", () => {
  it("shows the host and path without the scheme", () => {
    expect(shortUrl("https://example.test/a/b?x=1")).toBe("example.test/a/b?x=1");
  });

  it("cuts a long address and keeps the start", () => {
    const long = `https://example.test/${"a".repeat(100)}`;
    const out = shortUrl(long);
    expect(out.length).toBeLessThanOrEqual(60);
    expect(out.endsWith("…")).toBe(true);
    expect(out.startsWith("example.test/aaa")).toBe(true);
  });

  it("drops a bare trailing slash", () => {
    expect(shortUrl("https://example.test/")).toBe("example.test");
  });

  it("returns what it was given when it is not an address", () => {
    expect(shortUrl("not an address")).toBe("not an address");
  });
});

describe("linkRows", () => {
  it("gives each link its clicks, its scanner clicks and its share of the verified clicks", () => {
    const rows = linkRows(
      report({
        clicks: { counted: 4, filtered: 1 },
        links: [
          { position: 1, url: "https://a.test/x", clicks: 3, filteredClicks: 1 },
          { position: 2, url: "https://b.test/y", clicks: 1, filteredClicks: 0 },
          { position: 3, url: "https://c.test/z", clicks: 0, filteredClicks: 0 },
        ],
      }),
    );
    expect(rows.map((row) => [row.shown, row.clicks, row.scanner, row.share])).toEqual([
      ["a.test/x", 3, 1, 75],
      ["b.test/y", 1, 0, 25],
      ["c.test/z", 0, 0, 0],
    ]);
  });

  it("has a share of 0 for every link when nobody clicked", () => {
    const rows = linkRows(
      report({
        clicks: { counted: 0, filtered: 0 },
        links: [{ position: 1, url: "https://a.test/x", clicks: 0, filteredClicks: 0 }],
      }),
    );
    expect(rows[0]?.share).toBe(0);
  });
});

describe("NOT_COUNTED_YET", () => {
  it("names what needs analytics, in plain words", () => {
    expect(NOT_COUNTED_YET).toEqual([
      "Human opens",
      "Finished reads",
      "How far people read",
      "Where web readers came from",
    ]);
  });
});
