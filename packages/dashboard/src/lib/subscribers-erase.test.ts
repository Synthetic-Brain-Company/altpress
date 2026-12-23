import { afterEach, describe, expect, it, vi } from "vitest";
import {
  canEraseSubscribers,
  eraseWarning,
  SUBSCRIBERS_EXPORT_URL,
  subscribersApi,
} from "./subscribers";

afterEach(() => vi.unstubAllGlobals());

describe("canEraseSubscribers", () => {
  it("is true only for the owner", () => {
    expect(canEraseSubscribers("owner")).toBe(true);
    expect(canEraseSubscribers("editor")).toBe(false);
    expect(canEraseSubscribers("author")).toBe(false);
    expect(canEraseSubscribers(undefined)).toBe(false);
  });
});

describe("eraseWarning", () => {
  it("names the reader, what goes, what stays, and that it cannot be undone", () => {
    const text = eraseWarning("ann@example.test");
    expect(text).toContain("ann@example.test");
    expect(text).toContain("Resend");
    expect(text).toContain("one-way mark");
    expect(text).toContain("cannot undo");
    expect(text).not.toContain("—");
  });
});

describe("subscribersApi.erase", () => {
  it("sends DELETE for the reader's ID", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ ok: true })));
    vi.stubGlobal("fetch", fetchMock);
    await subscribersApi.erase("sub_abc");
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/v1/subscribers/sub_abc",
      expect.objectContaining({ method: "DELETE" }),
    );
  });
});

describe("export link", () => {
  it("points at the CSV route", () => {
    expect(SUBSCRIBERS_EXPORT_URL).toBe("/api/v1/subscribers/export.csv");
  });
});
