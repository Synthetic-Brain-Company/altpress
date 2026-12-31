import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { WIZARD_STEPS } from "../lib/setup-wizard";
import { SiteCodePage } from "./site-code";

const EMPTY = { gaId: "", gtmId: "", head: "", bodyStart: "", bodyEnd: "" };

function page(initial: typeof EMPTY) {
  const client = new QueryClient();
  return renderToString(
    createElement(QueryClientProvider, { client }, createElement(SiteCodePage, { initial })),
  ).replaceAll("<!-- -->", "");
}

describe("the Site code page", () => {
  it("shows only the Google Analytics ID before launch (D-146)", () => {
    const html = page(EMPTY);
    expect(html).toContain("Google Analytics ID");
    expect(html).toContain('placeholder="G-ABC123XYZ"');
    for (const hidden of [
      "Google Tag Manager ID",
      "GTM-ABC123",
      "Your own code",
      "Body start",
      "Body end",
      "Header",
      "<textarea",
    ])
      expect(html).not.toContain(hidden);
  });

  it("tells the owner when old Tag Manager or own code is saved but switched off", () => {
    expect(page(EMPTY)).not.toContain("switched off");
    for (const old of [
      { gtmId: "GTM-ABC123" },
      { head: "<meta>" },
      { bodyEnd: "<script></script>" },
    ]) {
      const html = page({ ...EMPTY, ...old });
      expect(html).toContain("switched off and does not run");
      expect(html).toContain("Nothing was deleted");
      expect(html).not.toContain("<textarea");
      expect(html).not.toContain("makes the security rules");
    }
  });

  it("warns about consent and lists where the code runs and where it never does", () => {
    const html = page(EMPTY);
    expect(html).toContain("cookies");
    expect(html).toContain("IP addresses");
    expect(html).toContain("EU and India");
    expect(html).toContain("no consent banner");
    expect(html).toContain("the home page, posts, pages, tags, categories, search");
    expect(html).toContain("sign-in, confirm and preferences pages, the feeds, and the emails");
  });

  it("has one main button that says what it does, and it starts off", () => {
    const html = page(EMPTY);
    expect(html).toContain("Save site code");
    expect(html.match(/type="submit"/g)).toHaveLength(1);
    expect(html).toMatch(/<button[^>]*type="submit"[^>]*disabled/);
  });

  it("shows no red warning and no tick box until there is code", () => {
    const html = page({ ...EMPTY, gaId: "G-ABC123XYZ" });
    expect(html).not.toContain("makes the security rules");
    expect(html).not.toContain("I understand this code runs");
  });
});

describe("the Site code page with old saved values", () => {
  it("does not talk about counting twice, because Tag Manager is switched off", () => {
    expect(page({ ...EMPTY, gaId: "G-ABC123XYZ", gtmId: "GTM-ABC123" })).not.toContain(
      "counted twice",
    );
  });
});

describe("the setup wizard", () => {
  it("says where the Exa key goes", () => {
    const step = WIZARD_STEPS.at(-1);
    expect(step?.why).toContain("Exa key");
    expect(step?.why).toContain("Agents page");
  });
});
