import { describe, expect, it } from "vitest";
import { cleanLinkAddress } from "./link-address";

// The server keeps only safe link addresses (`safeUrl` in packages/editor). This check runs first,
// in the editor, so a writer learns at once that an address cannot be used, and a bare address
// such as example.com does not need the https:// typed by hand.

function ok(input: string): string {
  const result = cleanLinkAddress(input);
  if (!result.ok) throw new Error(`expected an address, got: ${result.message}`);
  return result.url;
}

describe("cleanLinkAddress", () => {
  it("keeps a full web address as it is", () => {
    expect(ok("https://example.com/a?b=1#c")).toBe("https://example.com/a?b=1#c");
    expect(ok("http://example.com")).toBe("http://example.com");
  });

  it("trims spaces around the address", () => {
    expect(ok("  https://example.com/a  ")).toBe("https://example.com/a");
  });

  it("adds https:// to an address that starts with a site name", () => {
    expect(ok("example.com")).toBe("https://example.com");
    expect(ok("www.example.com/docs")).toBe("https://www.example.com/docs");
    expect(ok("blog.example.co.in/a")).toBe("https://blog.example.co.in/a");
  });

  it("turns an email address into a mailto link", () => {
    expect(ok("name@example.com")).toBe("mailto:name@example.com");
    expect(ok("mailto:name@example.com")).toBe("mailto:name@example.com");
  });

  it("allows a path on the same site and a place on the same page", () => {
    expect(ok("/about")).toBe("/about");
    expect(ok("#top")).toBe("#top");
  });

  it("refuses an empty address and says what to do", () => {
    const result = cleanLinkAddress("   ");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).toMatch(/type a web address/i);
  });

  it("refuses addresses that run a program or hide where they go", () => {
    for (const bad of [
      "javascript:alert(1)",
      "JaVaScRiPt:alert(1)",
      "data:text/html,<b>x</b>",
      "//evil.example.com",
      "ftp://example.com",
      "two words.com",
      "https://exa mple.com",
      "https://example.com/\u0000",
      "not an address",
      "localhost",
    ]) {
      const result = cleanLinkAddress(bad);
      expect(result.ok, bad).toBe(false);
      if (!result.ok) expect(result.message).toMatch(/https:\/\//);
    }
  });

  it("refuses an address that is too long for the server", () => {
    expect(cleanLinkAddress(`https://example.com/${"a".repeat(2000)}`).ok).toBe(false);
  });
});
