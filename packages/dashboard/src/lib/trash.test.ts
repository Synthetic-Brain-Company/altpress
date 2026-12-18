import { describe, expect, it } from "vitest";
import { describe as activityWords } from "./activity";
import { deletedLabel, purgeLabel, restoredNote, TRASH_NOTE, trashApi } from "./trash";

const NOW = new Date("2026-12-18T10:00:00Z");
const DAY = 86_400_000;

describe("purgeLabel", () => {
  it("counts the days left, rounding up, and says soon when the time has come", () => {
    expect(purgeLabel(new Date(NOW.getTime() + 12 * DAY).toISOString(), NOW)).toBe(
      "Gone for good in 12 days",
    );
    expect(purgeLabel(new Date(NOW.getTime() + 1.2 * DAY).toISOString(), NOW)).toBe(
      "Gone for good in 2 days",
    );
    expect(purgeLabel(new Date(NOW.getTime() + 3_600_000).toISOString(), NOW)).toBe(
      "Gone for good in 1 day",
    );
    expect(purgeLabel(NOW.toISOString(), NOW)).toBe("Gone for good soon");
    expect(purgeLabel(new Date(NOW.getTime() - DAY).toISOString(), NOW)).toBe("Gone for good soon");
  });
});

describe("deletedLabel", () => {
  it("says how long ago a post was deleted", () => {
    const ago = (ms: number) => new Date(NOW.getTime() - ms).toISOString();
    expect(deletedLabel(ago(10_000), NOW)).toBe("Deleted just now");
    expect(deletedLabel(ago(8 * 60_000), NOW)).toBe("Deleted 8 min ago");
    expect(deletedLabel(ago(5 * 3_600_000), NOW)).toBe("Deleted 5 h ago");
    expect(deletedLabel(ago(DAY), NOW)).toBe("Deleted 1 day ago");
    expect(deletedLabel(ago(9 * DAY), NOW)).toBe("Deleted 9 days ago");
  });
});

describe("words", () => {
  it("tells the writer a restored post is a draft, and the trash lasts 30 days", () => {
    expect(restoredNote({ title: "My post" })).toBe(
      '"My post" is back as a draft. Publish it again when you are ready.',
    );
    expect(TRASH_NOTE).toContain("30 days");
  });

  it("has words for the trash in the activity log", () => {
    expect(activityWords({ action: "post.restored", targetId: null, details: {} })).toBe(
      "Brought a post back from the trash",
    );
    expect(activityWords({ action: "post.purged", targetId: null, details: {} })).toBe(
      "Removed a post from the trash for good",
    );
  });
});

describe("trashApi", () => {
  it("asks for the trash a page at a time and restores with a POST", async () => {
    const calls: { url: string; method: string | undefined }[] = [];
    const real = globalThis.fetch;
    globalThis.fetch = (async (url: string, init?: RequestInit) => {
      calls.push({ url, method: init?.method });
      return new Response(JSON.stringify({ data: [], nextCursor: null, id: "pst_a" }), {
        status: 200,
      });
    }) as typeof fetch;
    try {
      await trashApi.list(null);
      await trashApi.list("abc");
      await trashApi.restore("pst_a");
    } finally {
      globalThis.fetch = real;
    }
    expect(calls).toEqual([
      { url: "/api/v1/posts/trash?limit=10", method: undefined },
      { url: "/api/v1/posts/trash?limit=10&cursor=abc", method: undefined },
      { url: "/api/v1/posts/pst_a/restore", method: "POST" },
    ]);
  });
});
