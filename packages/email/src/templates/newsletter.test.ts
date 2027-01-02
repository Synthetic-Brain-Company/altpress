import { describe, expect, it } from "vitest";
import { newsletterFrame } from "./newsletter";

const UNSUBSCRIBE = "{{{RESEND_UNSUBSCRIBE_URL}}}";
const parts = {
  title: "Why small presses matter",
  siteName: "The Example Press",
  preview: "A short line for the inbox list",
  postUrl: "https://news.example.test/why-small-presses",
  origin: "https://news.example.test",
  addressLines: ["1 Example Road", "Town, 12345"],
  bodyHtml: "<p>The first words</p><h2>A heading</h2>",
  unsubscribeUrl: UNSUBSCRIBE,
};

describe("the newsletter frame", () => {
  it("is a full page with the title as a link, the body, and the footer links", () => {
    const html = newsletterFrame(parts);
    expect(html.startsWith("<!DOCTYPE html>")).toBe(true);
    expect(html).toMatch(/<html[^>]*lang="en"/);
    expect(html).toContain('name="color-scheme" content="light"');
    expect(html).toContain('name="viewport"');
    expect(html).toMatch(
      /<h1[^>]*><a href="https:\/\/news\.example\.test\/why-small-presses"[^>]*>Why small presses matter<\/a><\/h1>/,
    );
    expect(html).toContain("<p>The first words</p><h2>A heading</h2>");
    expect(html).toContain("signed up for The Example Press");
    expect(html).toContain('href="https://news.example.test/preferences"');
    expect(html).toContain(`href="${UNSUBSCRIBE}"`);
    expect(html).toContain("1 Example Road");
    expect(html).toContain("Town, 12345");
  });

  it("shows the preview line hidden, for the inbox list", () => {
    expect(newsletterFrame(parts)).toMatch(
      /display:none[^>]*>[^<]*A short line for the inbox list/,
    );
  });

  it("has a button that reads the post on the web", () => {
    const html = newsletterFrame(parts);
    expect(html).toContain("Read it on the web");
  });

  it("escapes the title, the name and the address", () => {
    const html = newsletterFrame({
      ...parts,
      title: "<script>alert(1)</script>",
      siteName: "<b>Press</b>",
      addressLines: ['<img src=x onerror="bad()">'],
    });
    expect(html).not.toContain("<script>alert(1)");
    expect(html).not.toContain("<b>Press</b>");
    expect(html).not.toContain('<img src=x onerror="bad()">');
  });

  it("writes every brace of the writer's text as a code, and keeps only the unsubscribe braces", () => {
    const html = newsletterFrame({
      ...parts,
      title: "Hi {{{contact.first_name}}}",
      siteName: "A {{{b}}} C",
    });
    const outsideStyle = html.replace(/<style[\s\S]*?<\/style>/g, "");
    expect(outsideStyle).not.toContain("{{{contact");
    expect(outsideStyle).not.toContain("{{{b}}}");
    expect(outsideStyle.split(UNSUBSCRIBE).length - 1).toBe(1);
    expect(outsideStyle.replaceAll(UNSUBSCRIBE, "")).not.toContain("{");
  });

  it("has the same look for every site: the colours come from one place", () => {
    const a = newsletterFrame(parts);
    const b = newsletterFrame({ ...parts, siteName: "Another", title: "Another title" });
    const colours = (html: string) => [...html.matchAll(/#[0-9a-f]{6}/gi)].map((m) => m[0]).sort();
    expect(colours(a)).toEqual(colours(b));
  });

  it("holds no script, no picture of its own and no web address but the ones it was given", () => {
    const html = newsletterFrame(parts);
    expect(html).not.toMatch(/<script|<iframe|<form|<img/i);
    const urls = [...new Set(html.match(/https?:\/\/[^\s"'<>)]+/g) ?? [])].sort();
    expect(urls).toEqual(
      [
        "https://news.example.test/preferences",
        "https://news.example.test/why-small-presses",
      ].sort(),
    );
  });

  it("shows the logo only when there is one", () => {
    expect(newsletterFrame(parts)).not.toContain("<img");
    const html = newsletterFrame({ ...parts, logoUrl: "https://news.example.test/logo.png" });
    expect(html).toContain('src="https://news.example.test/logo.png"');
  });
});
