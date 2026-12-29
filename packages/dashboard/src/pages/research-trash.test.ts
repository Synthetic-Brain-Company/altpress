import { type InfiniteData, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { TrashPage } from "../lib/research";
import { ApiProblem } from "../lib/settings-api";
import { Research, ResearchTrash } from "./research";

vi.mock("@tanstack/react-router", async () => {
  const { createElement: h } = await import("react");
  return {
    Link: ({ to, children }: { to: string; children: unknown }) =>
      h("a", { href: to }, children as string),
  };
});

function render(
  node: () => ReturnType<typeof createElement>,
  seed: (c: QueryClient) => void = () => {},
) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, retryOnMount: false } },
  });
  seed(client);
  return renderToString(createElement(QueryClientProvider, { client }, node())).replaceAll(
    "<!-- -->",
    "",
  );
}

const trash =
  (items: TrashPage["items"], nextCursor: string | null = null) =>
  (c: QueryClient) =>
    c.setQueryData<InfiniteData<TrashPage, string | undefined>>(["research-trash"], {
      pages: [{ items, nextCursor }],
      pageParams: [undefined],
    });

const item = (over: Partial<TrashPage["items"][number]> = {}): TrashPage["items"][number] => ({
  id: "rpk_one",
  question: "What is the UPI fee?",
  summary: "S",
  createdAt: "2026-12-01T10:00:00Z",
  deletedAt: "2026-12-15T10:00:00Z",
  purgeAt: "2027-01-14T10:00:00Z",
  ...over,
});

const view = (seed?: (c: QueryClient) => void) => render(() => createElement(ResearchTrash), seed);

describe("ResearchTrash", () => {
  it("says what the trash is and how long a pack stays", () => {
    const html = view(trash([item()]));
    expect(html).toContain("Recently deleted");
    expect(html).toContain(
      "A deleted pack stays here for 30 days. You can bring it back until then.",
    );
  });

  it("lists each pack with its question, the day it was deleted and the day it goes for good", () => {
    const html = view(trash([item(), item({ id: "rpk_two", question: "Who pays it?" })]));
    expect(html).toContain("What is the UPI fee?");
    expect(html).toContain("Who pays it?");
    expect(html).toContain("Deleted 15 Dec 2026. Deleted for good on 14 Jan 2027.");
  });

  it("has a Restore button with an icon and a word, named for its pack", () => {
    const html = view(trash([item()]));
    expect(html).toContain('aria-label="Restore the pack: What is the UPI fee?"');
    expect(html).toMatch(/<svg[^>]*aria-hidden="true"[^>]*>[\s\S]*?<\/svg>Restore</);
    expect(html).not.toContain("bg-accent ");
  });

  it("has loading, empty and error states", () => {
    expect(view()).toContain("Loading…");
    expect(view(trash([]))).toContain("No deleted packs.");
    const broken = view((c) =>
      c
        .getQueryCache()
        .build(c, { queryKey: ["research-trash"] })
        .setState({
          status: "error",
          error: new ApiProblem("x", "The trash did not load.", null),
          fetchStatus: "idle",
        } as never),
    );
    expect(broken).toContain("The trash did not load.");
    expect(broken).toContain("Try again");
  });

  it("offers more only when there are more", () => {
    expect(view(trash([item()], "next"))).toContain("Show more");
    expect(view(trash([item()], null))).not.toContain("Show more");
  });

  it("is on the Research page after the earlier packs", () => {
    const html = render(() => createElement(Research));
    expect(html.indexOf('id="deleted-packs"')).toBeGreaterThan(html.indexOf('id="earlier-packs"'));
  });
});
