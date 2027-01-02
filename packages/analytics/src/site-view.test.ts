import { describe, expect, it } from "vitest";
import {
  cleanCountry,
  cleanPath,
  deviceClass,
  referrerHost,
  SITE_SCRIPT,
  SITE_SCRIPT_SOURCE,
  utcDay,
  visitorHash,
} from "./site-view";

describe("cleanPath", () => {
  it("keeps the path and drops the query and the part after #", () => {
    expect(cleanPath("/my-post?utm_source=mail#top")).toBe("/my-post");
    expect(cleanPath("/")).toBe("/");
  });

  it("drops a slash at the end, but not the only one", () => {
    expect(cleanPath("/tag/news/")).toBe("/tag/news");
  });

  it("refuses what is not a path on a reader page", () => {
    for (const bad of [
      "",
      "my-post",
      "//evil.example",
      "https://evil.example/x",
      "/admin",
      "/admin/posts",
      "/api/v1/posts",
      "/auth/sign-in",
      "/e/c/iss_1/1",
      "/x\u0000y",
      `/${"a".repeat(300)}`,
      42,
      null,
    ]) {
      expect(cleanPath(bad), String(bad)).toBeNull();
    }
  });
});

describe("referrerHost", () => {
  it("gives the host of another site, without www", () => {
    expect(referrerHost("https://www.Example.com/a/b?c=1", "news.test")).toBe("example.com");
    expect(referrerHost("https://news.ycombinator.com/item?id=1", "news.test")).toBe(
      "news.ycombinator.com",
    );
  });

  it("gives null for the same site, no referrer, and anything that is not a web address", () => {
    expect(referrerHost("https://news.test/other", "news.test")).toBeNull();
    expect(referrerHost("https://www.news.test/other", "news.test")).toBeNull();
    expect(referrerHost("", "news.test")).toBeNull();
    expect(referrerHost("not a url", "news.test")).toBeNull();
    expect(referrerHost("android-app://com.google.android.gm", "news.test")).toBeNull();
    expect(referrerHost(undefined, "news.test")).toBeNull();
  });
});

describe("deviceClass", () => {
  it("tells a phone, a tablet and a computer apart", () => {
    expect(
      deviceClass("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile/15E148"),
    ).toBe("mobile");
    expect(deviceClass("Mozilla/5.0 (Linux; Android 14; Pixel 8) Mobile Safari/537.36")).toBe(
      "mobile",
    );
    expect(deviceClass("Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)")).toBe("tablet");
    expect(deviceClass("Mozilla/5.0 (X11; Linux x86_64) Chrome/120.0")).toBe("desktop");
    expect(deviceClass("")).toBe("desktop");
  });
});

describe("cleanCountry", () => {
  it("keeps a two letter country and drops the rest", () => {
    expect(cleanCountry("in")).toBe("IN");
    expect(cleanCountry("XX")).toBeNull();
    expect(cleanCountry("T1")).toBeNull();
    expect(cleanCountry("India")).toBeNull();
    expect(cleanCountry(undefined)).toBeNull();
  });
});

describe("utcDay", () => {
  it("is the day in UTC", () => {
    expect(utcDay(new Date("2027-01-02T23:59:59Z"))).toBe("2027-01-02");
    expect(utcDay(new Date("2027-01-03T00:00:00Z"))).toBe("2027-01-03");
  });
});

describe("visitorHash", () => {
  const key = btoa("k".repeat(32));

  it("is the same for the same visitor on the same day", async () => {
    const one = await visitorHash(key, "2027-01-02", "news.test", "203.0.113.5", "Chrome");
    const two = await visitorHash(key, "2027-01-02", "news.test", "203.0.113.5", "Chrome");
    expect(one).toBe(two);
    expect(one).toMatch(/^[A-Za-z0-9_-]{22}$/);
  });

  it("changes the next day, so nobody can be followed", async () => {
    const day1 = await visitorHash(key, "2027-01-02", "news.test", "203.0.113.5", "Chrome");
    const day2 = await visitorHash(key, "2027-01-03", "news.test", "203.0.113.5", "Chrome");
    expect(day1).not.toBe(day2);
  });

  it("differs for another address, another browser, another site and another key", async () => {
    const base = await visitorHash(key, "2027-01-02", "news.test", "203.0.113.5", "Chrome");
    expect(await visitorHash(key, "2027-01-02", "news.test", "203.0.113.6", "Chrome")).not.toBe(
      base,
    );
    expect(await visitorHash(key, "2027-01-02", "news.test", "203.0.113.5", "Firefox")).not.toBe(
      base,
    );
    expect(await visitorHash(key, "2027-01-02", "other.test", "203.0.113.5", "Chrome")).not.toBe(
      base,
    );
    expect(
      await visitorHash(btoa("z".repeat(32)), "2027-01-02", "news.test", "203.0.113.5", "Chrome"),
    ).not.toBe(base);
  });

  it("does not hold the address", async () => {
    const hash = await visitorHash(key, "2027-01-02", "news.test", "203.0.113.5", "Chrome");
    expect(hash).not.toContain("203");
  });
});

describe("the site script", () => {
  it("fits in 2 KB", () => {
    expect(new TextEncoder().encode(SITE_SCRIPT).length).toBeLessThanOrEqual(2048);
  });

  it("uses no cookie and no browser storage", () => {
    expect(SITE_SCRIPT).not.toMatch(/cookie|localStorage|sessionStorage|indexedDB/i);
  });

  it("talks only to this site", () => {
    expect(SITE_SCRIPT).not.toMatch(/https?:\/\//);
    expect(SITE_SCRIPT).toContain("/e/v");
    expect(SITE_SCRIPT).toContain("/e/p");
  });

  it("has the hash that the content policy names", async () => {
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(SITE_SCRIPT));
    const hash = btoa(String.fromCharCode(...new Uint8Array(digest)));
    expect(SITE_SCRIPT_SOURCE).toBe(`'sha256-${hash}'`);
  });

  it("is plain text that parses as JavaScript", () => {
    expect(() => new Function(SITE_SCRIPT)).not.toThrow();
  });
});
