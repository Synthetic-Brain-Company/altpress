import { describe, expect, it } from "vitest";
import {
  dateLabel,
  deleteWarning,
  deliveryLabel,
  postsApi,
  rangeLabel,
  rowAction,
  statusView,
  viewAddress,
} from "./posts";

const NOW = new Date("2026-12-17T10:00:00Z");

describe("statusView", () => {
  it("says Agent draft only for a draft that an agent made", () => {
    expect(statusView({ status: "draft", createdBy: "agent" })).toEqual({
      label: "Agent draft",
      tone: "agent",
    });
    expect(statusView({ status: "draft", createdBy: "person" })).toEqual({
      label: "Draft",
      tone: "draft",
    });
    expect(statusView({ status: "published", createdBy: "agent" }).label).toBe("Published");
    expect(statusView({ status: "scheduled", createdBy: "person" }).label).toBe("Scheduled");
  });
});

describe("deliveryLabel", () => {
  it("names where a post goes", () => {
    expect(["none", "web", "email", "both"].map((d) => deliveryLabel(d as "none"))).toEqual([
      "Not set",
      "Web only",
      "Email",
      "Web and email",
    ]);
  });
});

describe("dateLabel", () => {
  const base = { scheduledAt: null, publishedAt: null };
  it("shows how long ago a draft was edited, then the day", () => {
    const at = (iso: string) => ({ ...base, status: "draft" as const, updatedAt: iso });
    expect(dateLabel(at("2026-12-17T09:59:40Z"), NOW, "UTC")).toBe("Edited just now");
    expect(dateLabel(at("2026-12-17T09:52:00Z"), NOW, "UTC")).toBe("Edited 8 min ago");
    expect(dateLabel(at("2026-12-17T05:00:00Z"), NOW, "UTC")).toBe("Edited 5 h ago");
    expect(dateLabel(at("2026-12-13T08:00:00Z"), NOW, "UTC")).toBe("Edited Sun 13 Dec");
  });

  it("shows the send time of a scheduled post and the day of a live one", () => {
    expect(
      dateLabel(
        {
          ...base,
          status: "scheduled",
          scheduledAt: "2026-12-18T07:00:00Z",
          updatedAt: "2026-12-10T00:00:00Z",
        },
        NOW,
        "UTC",
      ),
    ).toBe("Fri 18 Dec, 7:00 AM");
    expect(
      dateLabel(
        {
          ...base,
          status: "published",
          publishedAt: "2026-12-14T08:00:00Z",
          updatedAt: "2026-12-14T08:00:00Z",
        },
        NOW,
        "UTC",
      ),
    ).toBe("Mon 14 Dec");
  });

  it("adds the year when it is not this year", () => {
    expect(
      dateLabel(
        {
          ...base,
          status: "published",
          publishedAt: "2025-03-02T08:00:00Z",
          updatedAt: "2025-03-02T08:00:00Z",
        },
        NOW,
        "UTC",
      ),
    ).toBe("Sun 2 Mar 2025");
  });
});

describe("rangeLabel", () => {
  it("counts from one and handles no posts", () => {
    expect(rangeLabel(0, 10, 48)).toBe("1 to 10 of 48");
    expect(rangeLabel(40, 8, 48)).toBe("41 to 48 of 48");
    expect(rangeLabel(0, 0, 0)).toBe("0 of 0");
    expect(rangeLabel(10, 4, null)).toBe("11 to 14");
  });
});

describe("postsApi.list", () => {
  it("asks for the tab, the search and the cursor, and nothing for All", async () => {
    const urls: string[] = [];
    const real = globalThis.fetch;
    globalThis.fetch = (async (url: string) => {
      urls.push(url);
      return new Response(JSON.stringify({ data: [], nextCursor: null, counts: {} }), {
        status: 200,
      });
    }) as typeof fetch;
    try {
      await postsApi.list({ tab: "all", search: "  ", cursor: null });
      await postsApi.list({ tab: "draft", search: " gold ", cursor: "abc" });
    } finally {
      globalThis.fetch = real;
    }
    expect(urls).toEqual([
      "/api/v1/posts?limit=10",
      "/api/v1/posts?limit=10&status=draft&q=gold&cursor=abc",
    ]);
  });
});

describe("rowAction", () => {
  it("lets a draft go live and a live post come down", () => {
    expect(rowAction({ status: "draft" })?.id).toBe("publish");
    expect(rowAction({ status: "published" })?.id).toBe("unpublish");
    expect(rowAction({ status: "scheduled" })).toBeNull();
  });
});

describe("viewAddress", () => {
  it("gives a live post its public address, and nothing to any other post", () => {
    expect(viewAddress({ status: "published", slug: "the-upi-fee" })).toBe("/the-upi-fee");
    expect(viewAddress({ status: "draft", slug: "the-upi-fee" })).toBeNull();
    expect(viewAddress({ status: "scheduled", slug: "the-upi-fee" })).toBeNull();
  });
});

describe("deleteWarning", () => {
  it("warns more for a live post", () => {
    expect(deleteWarning({ status: "draft", title: "A" })).toBe('Delete "A"?');
    expect(deleteWarning({ status: "published", title: "A" })).toContain("leaves your site");
  });
});
