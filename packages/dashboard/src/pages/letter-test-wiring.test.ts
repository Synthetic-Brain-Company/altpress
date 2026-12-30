import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { LetterDraft } from "../lib/newsletter-writing";
import { DraftView } from "./newsletter-writing";

vi.mock("@tanstack/react-router", async () => {
  const { createElement: h } = await import("react");
  return {
    Link: ({ to, children }: { to: string; children: unknown }) =>
      h("a", { href: to }, children as string),
  };
});
// Shows which post the letter hands to the test button, so the wiring can be checked.
vi.mock("./letter-test-email", async () => {
  const { createElement: h } = await import("react");
  return {
    LetterTestEmail: ({ postId }: { postId: string }) => h("span", { "data-test-for": postId }),
  };
});

describe("the test button on the letter", () => {
  it("is given the ID of the draft post, not the ID of the letter", () => {
    const draft = {
      id: "ndr_the_letter",
      postId: "pst_the_post",
      researchPackId: "",
      title: "This week",
      note: "",
      subjects: [],
      previews: [],
      createdAt: "2026-12-01T10:00:00Z",
    } as unknown as LetterDraft;
    const client = new QueryClient();
    const html = renderToString(
      createElement(QueryClientProvider, { client }, createElement(DraftView, { draft })),
    );
    expect(html).toContain('data-test-for="pst_the_post"');
    expect(html).not.toContain("ndr_the_letter");
  });
});
