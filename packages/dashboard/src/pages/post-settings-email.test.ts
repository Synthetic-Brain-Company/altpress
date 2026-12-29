import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement, createRef } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PostSettings } from "./post-settings";

function render(emailSubject: string, emailPreview: string, title = "The UPI fee") {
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
          cover: null,
          author: null,
          seoTitle: "",
          seoDescription: "",
          emailSubject,
          emailPreview,
          slug: "the-upi-fee",
        },
        status: "draft",
        title,
        open: true,
        onClose: () => {},
        returnFocus: createRef<HTMLElement>(),
      }),
    ),
  ).replaceAll("<!-- -->", "");
}

describe("the Email section of the post settings", () => {
  const html = render("Who pays the UPI fee?", "A line for the inbox.");

  it("has a labelled subject box and preview box with what was saved", () => {
    expect(html).toContain('for="email-subject"');
    expect(html).toContain("Subject line");
    expect(html).toContain('value="Who pays the UPI fee?"');
    expect(html).toContain('for="email-preview"');
    expect(html).toContain("Preview text");
    expect(html).toContain('value="A line for the inbox."');
  });

  it("says what an empty box does, and how long the text is", () => {
    expect(html).toContain(
      "21 characters. About 50 show best in an inbox. Empty uses the post title.",
    );
    expect(html).toContain(
      "21 characters. About 90 show best in an inbox. Empty uses the start of your text.",
    );
  });

  it("shows the post title as what an empty subject falls back to", () => {
    expect(render("", "")).toContain('placeholder="The UPI fee"');
    expect(render("", "", "")).toContain('placeholder="Uses the post title"');
  });

  it("sits before the SEO section, with both boxes limited in length", () => {
    expect(html.indexOf('id="settings-email"')).toBeGreaterThan(-1);
    expect(html.indexOf('id="settings-email"')).toBeLessThan(html.indexOf('id="settings-seo"'));
    expect(html).toContain('maxLength="150"');
    expect(html).toContain('maxLength="200"');
  });
});
