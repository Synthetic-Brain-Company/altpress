import { describe, expect, it } from "vitest";
import { exportZipUrl } from "./export";
import { bannerText, hasSamples, ownCounts, removeQuestion } from "./samples";

describe("the sample banner text (D-151)", () => {
  it("counts posts and pages together, and speaks of one in the singular", () => {
    expect(bannerText({ posts: 4, pages: 1, pictures: 4 })).toBe(
      "Your site has 5 sample posts and pages.",
    );
    expect(bannerText({ posts: 1, pages: 0, pictures: 0 })).toBe(
      "Your site has 1 sample post or page.",
    );
  });

  it("asks what will go and says the writer's own posts stay", () => {
    expect(removeQuestion({ posts: 4, pages: 1, pictures: 4 })).toBe(
      "Remove all sample content? This deletes 4 sample posts, 1 sample page and 4 pictures. Your own posts are not touched.",
    );
    expect(removeQuestion({ posts: 1, pages: 0, pictures: 0 })).toBe(
      "Remove all sample content? This deletes 1 sample post. Your own posts are not touched.",
    );
  });

  it("shows only while a sample post or page is left", () => {
    expect(hasSamples(undefined)).toBe(false);
    expect(hasSamples({ posts: 0, pages: 0, pictures: 4 })).toBe(false);
    expect(hasSamples({ posts: 0, pages: 1, pictures: 0 })).toBe(true);
  });
});

describe("the numbers on Home leave samples out", () => {
  const counts = { all: 7, draft: 1, scheduled: 1, published: 5 };
  it("takes the sample rows away from each number", () => {
    expect(ownCounts(counts, { all: 5, draft: 0, scheduled: 0, published: 5 })).toEqual({
      all: 2,
      draft: 1,
      scheduled: 1,
      published: 0,
    });
  });

  it("changes nothing when the server sends no sample counts, and never goes below zero", () => {
    expect(ownCounts(counts, undefined)).toBe(counts);
    expect(ownCounts(counts, { all: 9, draft: 9, scheduled: 9, published: 9 })).toEqual({
      all: 0,
      draft: 0,
      scheduled: 0,
      published: 0,
    });
  });
});

describe("sample posts in the export", () => {
  it("are left out of the zip address unless the owner ticks the box", () => {
    expect(exportZipUrl(false)).toBe("/api/v1/exports/site.zip");
    expect(exportZipUrl(true)).toBe("/api/v1/exports/site.zip?includeSamples=true");
  });
});
