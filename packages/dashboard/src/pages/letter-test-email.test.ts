import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { LetterDraft } from "../lib/newsletter-writing";
import { LetterTestEmail } from "./letter-test-email";
import { DraftView } from "./newsletter-writing";

vi.mock("@tanstack/react-router", async () => {
  const { createElement: h } = await import("react");
  return {
    Link: ({ to, children }: { to: string; children: unknown }) =>
      h("a", { href: to }, children as string),
  };
});

function render(node: () => ReturnType<typeof createElement>) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, retryOnMount: false } },
  });
  return renderToString(createElement(QueryClientProvider, { client }, node())).replaceAll(
    "<!-- -->",
    "",
  );
}

const draft: LetterDraft = {
  id: "ndr_one",
  postId: "pst_one",
  runId: "run_one",
  researchPackId: "",
  title: "This week",
  note: "",
  subjects: ["One", "Two"],
  previews: ["Three"],
  sourcePostIds: [],
  createdAt: "2026-12-01T10:00:00Z",
} as unknown as LetterDraft;

describe("LetterTestEmail", () => {
  const html = render(() => createElement(LetterTestEmail, { postId: "pst_one" }));

  it("has a button with an icon and the words 'Send a test to me'", () => {
    expect(html).toContain("Send a test to me");
    expect(html).toMatch(/<svg[^>]*aria-hidden="true"/);
    expect(html).toContain('type="button"');
    expect(html).not.toContain('disabled=""');
  });

  it("says the test goes only to the writer's own address", () => {
    expect(html).toContain("The test goes only to your own address.");
  });

  it("says which subject and preview the test uses, and what happens with none", () => {
    expect(html).toContain("the subject line and preview text you put in the email");
    expect(html).toContain("If you picked none, it uses the post title.");
  });

  it("shows no result before the button is pressed", () => {
    expect(html).not.toContain('role="status"');
    expect(html).not.toContain('role="alert"');
  });

  it("is not the main indigo button", () => {
    expect(html).not.toContain("bg-accent");
  });
});

describe("the letter on the Newsletter writing screen", () => {
  const html = render(() => createElement(DraftView, { draft }));

  it("has the test button next to the way into the editor", () => {
    expect(html).toContain("Open the draft in the editor");
    expect(html).toContain("Send a test to me");
    expect(html.indexOf("Open the draft in the editor")).toBeLessThan(
      html.indexOf("Send a test to me"),
    );
  });

  it("still lists the subject lines after the test button", () => {
    expect(html.indexOf("Send a test to me")).toBeLessThan(html.indexOf("Subject lines"));
  });
});

describe("the link check on the letter", () => {
  const html = render(() => createElement(DraftView, { draft }));

  it("has the check after the test button and before the subject lines", () => {
    expect(html).toContain("Check the links");
    expect(html.indexOf("Send a test to me")).toBeLessThan(html.indexOf("Check the links"));
    expect(html.indexOf("Check the links")).toBeLessThan(html.indexOf("Subject lines"));
  });
});

describe("the picture check on the letter", () => {
  const html = render(() => createElement(DraftView, { draft }));

  it("has the check after the link check and before the subject lines", () => {
    expect(html).toContain("Check the pictures");
    expect(html.indexOf("Check the links")).toBeLessThan(html.indexOf("Check the pictures"));
    expect(html.indexOf("Check the pictures")).toBeLessThan(html.indexOf("Subject lines"));
  });
});
