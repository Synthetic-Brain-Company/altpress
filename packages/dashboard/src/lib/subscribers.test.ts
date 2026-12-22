import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ageLabel,
  emptyText,
  SUBSCRIBER_TABS,
  SUBSCRIBERS_PAGE_SIZE,
  sourceLabel,
  statusLabel,
  subscribersApi,
} from "./subscribers";

const NOW = new Date("2026-12-22T10:00:00Z");
const MIN = 60_000;

describe("ageLabel", () => {
  it("says just now under a minute", () => {
    expect(ageLabel(new Date(NOW.getTime() - 30_000).toISOString(), NOW)).toBe("just now");
  });
  it("counts minutes, hours and days", () => {
    expect(ageLabel(new Date(NOW.getTime() - 1 * MIN).toISOString(), NOW)).toBe("1 min ago");
    expect(ageLabel(new Date(NOW.getTime() - 8 * MIN).toISOString(), NOW)).toBe("8 min ago");
    expect(ageLabel(new Date(NOW.getTime() - 59 * MIN).toISOString(), NOW)).toBe("59 min ago");
    expect(ageLabel(new Date(NOW.getTime() - 60 * MIN).toISOString(), NOW)).toBe("1 h ago");
    expect(ageLabel(new Date(NOW.getTime() - 23 * 60 * MIN).toISOString(), NOW)).toBe("23 h ago");
    expect(ageLabel(new Date(NOW.getTime() - 24 * 60 * MIN).toISOString(), NOW)).toBe("1 day ago");
    expect(ageLabel(new Date(NOW.getTime() - 3 * 24 * 60 * MIN).toISOString(), NOW)).toBe(
      "3 days ago",
    );
  });
});

describe("labels", () => {
  it("has one tab for each status, confirmed first", () => {
    expect(SUBSCRIBER_TABS.map((tab) => tab.id)).toEqual([
      "confirmed",
      "pending",
      "unsubscribed",
      "bounced",
      "complained",
    ]);
  });
  it("uses plain words for each status", () => {
    expect(statusLabel("pending")).toBe("Waiting to confirm");
    expect(statusLabel("complained")).toBe("Marked as spam");
  });
  it("names the sign-up form, and shows any other source as it is", () => {
    expect(sourceLabel("site")).toBe("Sign-up form");
    expect(sourceLabel("import")).toBe("import");
  });
  it("has a title and a sentence for every empty tab", () => {
    for (const tab of SUBSCRIBER_TABS) {
      const text = emptyText(tab.id);
      expect(text.title.length).toBeGreaterThan(0);
      expect(text.text.length).toBeGreaterThan(0);
      expect(`${text.title}${text.text}`).not.toContain("—");
    }
  });
});

describe("subscribersApi", () => {
  const calls: string[] = [];
  afterEach(() => {
    vi.unstubAllGlobals();
    calls.length = 0;
  });
  function answer(body: unknown) {
    vi.stubGlobal("fetch", async (url: string) => {
      calls.push(url);
      return new Response(JSON.stringify(body));
    });
  }

  it("asks for one status, one page size and the cursor", async () => {
    answer({ data: [], nextCursor: null });
    await subscribersApi.list("pending", "abc");
    const url = new URL(calls[0] ?? "", "http://x");
    expect(url.pathname).toBe("/api/v1/subscribers");
    expect(url.searchParams.get("status")).toBe("pending");
    expect(url.searchParams.get("limit")).toBe(String(SUBSCRIBERS_PAGE_SIZE));
    expect(url.searchParams.get("cursor")).toBe("abc");
  });

  it("sends no cursor for the first page", async () => {
    answer({ data: [], nextCursor: null });
    await subscribersApi.list("confirmed", null);
    expect(new URL(calls[0] ?? "", "http://x").searchParams.has("cursor")).toBe(false);
  });

  it("reads the counts", async () => {
    const counts = { total: 1, byStatus: { confirmed: 1 } };
    answer(counts);
    expect(await subscribersApi.count()).toEqual(counts);
    expect(calls[0]).toBe("/api/v1/subscribers/count");
  });
});
