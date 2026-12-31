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
  it("shows the two ID fields, the three code boxes and what they do", () => {
    const html = page(EMPTY);
    expect(html).toContain("Google Analytics ID");
    expect(html).toContain("Google Tag Manager ID");
    expect(html).toContain('placeholder="G-ABC123XYZ"');
    expect(html).toContain('placeholder="GTM-ABC123"');
    for (const label of ["Header", "Body start", "Body end"]) expect(html).toContain(label);
    expect(html).toContain("end of the page&#x27;s head");
    expect(html).toContain("right after the body tag opens");
    expect(html).toContain("just before the body tag closes");
    expect(html).toContain('maxLength="10000"');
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

  it("shows the red warning when a code box has text", () => {
    const html = page({ ...EMPTY, bodyEnd: "<script></script>" });
    expect(html).toContain("makes the security rules of every reader page wider");
    expect(html).toContain("empty the box and save");
  });

  it("warns about counting twice when both IDs are set", () => {
    expect(page({ ...EMPTY, gaId: "G-ABC123XYZ", gtmId: "GTM-ABC123" })).toContain("counted twice");
    expect(page({ ...EMPTY, gaId: "G-ABC123XYZ" })).not.toContain("counted twice");
  });
});

describe("the setup wizard", () => {
  it("says where the Exa key goes", () => {
    const step = WIZARD_STEPS.at(-1);
    expect(step?.why).toContain("Exa key");
    expect(step?.why).toContain("Agents page");
  });
});
