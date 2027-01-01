import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement, createRef } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PostSettings } from "./post-settings";

// The panel is 384 px wide at most. With a cover picture there are three buttons in one row.
// They were squeezed: "Change picture" and "Your pictures" broke into two lines and the icon sat
// on top of the words.

function render(cover: boolean) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, retryOnMount: false } },
  });
  return renderToString(
    createElement(
      QueryClientProvider,
      { client },
      createElement(PostSettings, {
        post: {
          id: "pst_a",
          tags: [],
          category: null,
          cover: cover ? { id: "med_a", url: "/media/a.jpg", width: 1200, height: 800 } : null,
          author: null,
          seoTitle: "",
          seoDescription: "",
          emailSubject: "",
          emailPreview: "",
          slug: "the-upi-fee",
        },
        status: "draft",
        title: "The UPI fee",
        open: true,
        onClose: () => {},
        returnFocus: createRef<HTMLElement>(),
      }),
    ),
  ).replaceAll("<!-- -->", "");
}

/** The opening tag of each button whose text is `label`. */
function buttonTag(html: string, label: string): string {
  const match = new RegExp(`<button[^>]*>(?:<[^>]*>)*[^<]*${label}`, "g").exec(html);
  if (!match) throw new Error(`No button says "${label}".`);
  return match[0];
}

describe("the cover picture buttons in the post settings", () => {
  const html = render(true);
  const row = html.slice(html.indexOf("Cover picture"), html.indexOf("Author"));

  it("can go to a second line when the panel is narrow", () => {
    const buttons = row.slice(row.indexOf("<button") - 120, row.indexOf("<button"));
    expect(buttons).toContain("flex-wrap");
  });

  it.each(["Change picture", "Your pictures", "Remove"])(
    "keeps the words of the %s button on one line",
    (label) => {
      const tag = buttonTag(row, label);
      expect(tag).toContain("whitespace-nowrap");
      expect(tag).toContain("shrink-0");
    },
  );

  it("does the same when there is no cover yet", () => {
    const empty = render(false);
    expect(buttonTag(empty, "Choose a picture")).toContain("whitespace-nowrap");
  });
});

describe("the address in the post settings", () => {
  const html = render(false);

  it("comes first, before Organise, and is no longer under SEO", () => {
    const address = html.indexOf('id="settings-address"');
    expect(address).toBeGreaterThan(-1);
    expect(address).toBeLessThan(html.indexOf('id="settings-organise"'));
    expect(html.indexOf('id="seo-address"')).toBeLessThan(html.indexOf('id="settings-organise"'));
    expect(html.indexOf('id="settings-seo"')).toBeGreaterThan(html.indexOf('id="seo-address"'));
  });

  it("says that it follows the title", () => {
    expect(html).toContain("It follows your title until you type your own.");
  });

  it("has a name for people who use a screen reader", () => {
    expect(html).toContain('aria-labelledby="settings-address"');
  });
});
