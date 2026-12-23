import { afterEach, describe, expect, it, vi } from "vitest";
import { canExportSite, EXPORT_ZIP_URL, exportApi, exportParts, sizeLabel } from "./export";

afterEach(() => vi.unstubAllGlobals());

describe("canExportSite", () => {
  it("is true only for the owner", () => {
    expect(canExportSite("owner")).toBe(true);
    expect(canExportSite("editor")).toBe(false);
    expect(canExportSite("author")).toBe(false);
    expect(canExportSite(undefined)).toBe(false);
  });
});

describe("sizeLabel", () => {
  it("rounds to a plain size", () => {
    expect(sizeLabel(0)).toBe("0 B");
    expect(sizeLabel(1023)).toBe("1023 B");
    expect(sizeLabel(1024)).toBe("1 KB");
    expect(sizeLabel(340 * 1024)).toBe("340 KB");
    expect(sizeLabel(12.44 * 1024 * 1024)).toBe("12.4 MB");
    expect(sizeLabel(1.2 * 1024 * 1024 * 1024)).toBe("1.2 GB");
  });
});

describe("exportParts", () => {
  it("names each part with its format and amount, and uses the right singular", () => {
    const parts = exportParts({
      posts: 1,
      media: 1,
      mediaBytes: 2048,
      subscribers: 1,
      problem: null,
    });
    expect(parts.map((part) => part.name)).toEqual([
      "Posts and pages",
      "Pictures",
      "Subscribers",
      "Topics",
    ]);
    expect(parts[0]?.size).toContain("1 post or page");
    expect(parts[1]?.size).toBe("1 picture, 2 KB");
    expect(parts[2]?.size).toBe("1 subscriber");
    const many = exportParts({ posts: 3, media: 0, mediaBytes: 0, subscribers: 0, problem: null });
    expect(many[0]?.size).toContain("3 posts and pages");
    expect(many[1]?.size).toBe("0 pictures, 0 B");
    expect(many[2]?.size).toBe("0 subscribers");
  });
});

describe("export API", () => {
  it("reads the summary from the exports route", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ posts: 2 })));
    vi.stubGlobal("fetch", fetchMock);
    await exportApi.summary();
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/v1/exports/summary",
      expect.objectContaining({ credentials: "same-origin" }),
    );
    expect(EXPORT_ZIP_URL).toBe("/api/v1/exports/site.zip");
  });
});
