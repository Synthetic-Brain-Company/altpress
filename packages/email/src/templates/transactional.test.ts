import { describe, expect, it } from "vitest";
import { renderTransactional } from "./transactional";

const base = {
  siteName: "The Example Press",
  preview: "Confirm your subscription",
  heading: "Confirm your subscription",
  paragraphs: ["Open the button below to confirm.", "The link works for 48 hours."],
  button: { label: "Confirm my subscription", url: "https://news.example.test/confirm/abc123" },
};

describe("the transactional email", () => {
  it("puts the name, the heading, the words and the button in the html", async () => {
    const html = await renderTransactional(base);
    expect(html).toContain("The Example Press");
    expect(html).toContain("Confirm your subscription");
    expect(html).toContain("Open the button below to confirm.");
    expect(html).toContain('href="https://news.example.test/confirm/abc123"');
    expect(html).toContain("Confirm my subscription");
  });

  it("shows the preview line, hidden, for the inbox list", async () => {
    const html = await renderTransactional(base);
    expect(html).toMatch(/display:none[^>]*>[^<]*Confirm your subscription/);
  });

  it("has the same look for every site: no site colour or font comes in", async () => {
    const a = await renderTransactional(base);
    const b = await renderTransactional({ ...base, siteName: "Another Blog" });
    expect(a.replaceAll("The Example Press", "X")).toBe(b.replaceAll("Another Blog", "X"));
  });

  it("shows the logo only when there is one, and then keeps the name as its alt text", async () => {
    expect(await renderTransactional(base)).not.toContain("<img");
    const html = await renderTransactional({
      ...base,
      logoUrl: "https://news.example.test/logo.png",
    });
    expect(html).toContain('src="https://news.example.test/logo.png"');
    expect(html).toContain('alt="The Example Press"');
  });

  it("escapes the site name and the words, so nothing can add markup", async () => {
    const html = await renderTransactional({
      ...base,
      siteName: "<script>alert(1)</script>",
      paragraphs: ['<img src=x onerror="bad()">'],
    });
    expect(html).not.toContain("<script>alert(1)</script>");
    expect(html).not.toContain('<img src=x onerror="bad()">');
  });

  it("puts the postal address and the stop link in the footer when they are given", async () => {
    const html = await renderTransactional({
      ...base,
      postalAddress: "1 Example Road\nExample City",
      stopUrl: "https://news.example.test/unsubscribe/tok",
    });
    expect(html).toContain("1 Example Road");
    expect(html).toContain("Example City");
    expect(html).toContain('href="https://news.example.test/unsubscribe/tok"');
    const plain = await renderTransactional(base);
    expect(plain).not.toContain("unsubscribe");
  });

  it("uses a web address only when it is http or https", async () => {
    const html = await renderTransactional({
      ...base,
      button: { label: "Go", url: "javascript:alert(1)" },
    });
    expect(html).not.toContain("javascript:");
    expect(html).not.toContain("<a ");
  });

  it("has no web address other than the ones it was given (the doctype has none)", async () => {
    const html = await renderTransactional(base);
    const urls = [...new Set(html.match(/https?:\/\/[^\s"'<>)]+/g) ?? [])];
    expect(urls).toEqual(["https://news.example.test/confirm/abc123"]);
    expect(html.startsWith("<!DOCTYPE html>")).toBe(true);
  });

  it("works without a button", async () => {
    const html = await renderTransactional({ ...base, button: undefined });
    expect(html).toContain("The link works for 48 hours.");
  });
});
