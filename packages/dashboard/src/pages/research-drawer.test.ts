import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { PackPage } from "../lib/research";
import { ResearchDrawer } from "./research-drawer";

function render(open: boolean, seed: (c: QueryClient) => void = () => {}) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, retryOnMount: false } },
  });
  seed(client);
  return renderToString(
    createElement(
      QueryClientProvider,
      { client },
      createElement(ResearchDrawer, {
        open,
        onInsert: () => "end" as const,
      }),
    ),
  ).replaceAll("<!-- -->", "");
}

const page: PackPage = {
  items: [
    {
      id: "rpk_one",
      question: "Why did the bridge close?",
      summary: "s",
      createdAt: "2026-12-15T10:00:00Z",
    },
  ],
  nextCursor: null,
};

function seedList(c: QueryClient, data: PackPage) {
  c.setQueryData(["research-packs"], { pages: [data], pageParams: [undefined] });
}

describe("the research drawer", () => {
  it("shows nothing while closed", () => {
    expect(render(false)).toBe("");
  });

  it("is a part of the side panel: no dialog, no overlay, no close button of its own", () => {
    const html = render(true);
    expect(html).not.toContain('role="dialog"');
    expect(html).not.toContain("fixed inset-0");
    expect(html).not.toContain("Close research packs");
    expect(html).toContain("Pick a pack to put its confirmed facts and sources into this post.");
  });

  it("says it is loading before the list arrives", () => {
    expect(render(true)).toContain("Loading packs…");
  });

  it("lists earlier packs with their date", () => {
    const html = render(true, (c) => seedList(c, page));
    expect(html).toContain("Why did the bridge close?");
    expect(html).toContain("15 Dec 2026");
    expect(html).not.toContain("Loading packs");
  });

  it("has an empty state that says what to do", () => {
    const html = render(true, (c) => seedList(c, { items: [], nextCursor: null }));
    expect(html).toContain(
      "No packs yet. Ask the Research agent a question on the Agents page first.",
    );
  });

  it("offers more packs when there are more", () => {
    const html = render(true, (c) => seedList(c, { ...page, nextCursor: "next" }));
    expect(html).toContain("Show more");
  });

  it("shows an error with a retry link", () => {
    const html = render(true, (c) => {
      const q = c
        .getQueryCache()
        .build(c, { queryKey: ["research-packs"], queryFn: () => Promise.reject(new Error("x")) });
      q.setState({
        status: "error",
        error: new Error("x"),
        fetchStatus: "idle",
        errorUpdateCount: 1,
        errorUpdatedAt: Date.now(),
        data: undefined,
      } as never);
    });
    expect(html).toContain('role="alert"');
    expect(html).toContain("Try again");
  });
});
