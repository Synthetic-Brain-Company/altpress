import { type InfiniteData, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { DeletedLetter, DeletedLetterPage } from "../lib/newsletter-writing";
import { ApiProblem } from "../lib/settings-api";
import { NewsletterWriting, RecentlyDeletedLetters } from "./newsletter-writing";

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
  (items: DeletedLetter[], nextCursor: string | null = null) =>
  (c: QueryClient) =>
    c.setQueryData<InfiniteData<DeletedLetterPage, string | undefined>>(["newsletter-trash"], {
      pages: [{ items, nextCursor }],
      pageParams: [undefined],
    });

const item = (over: Partial<DeletedLetter> = {}): DeletedLetter => ({
  id: "ndr_one",
  postId: "pst_one",
  title: "This week: fees and bridges",
  createdAt: "2026-12-01T10:00:00Z",
  deletedAt: "2026-12-15T10:00:00Z",
  purgeAt: "2027-01-14T10:00:00Z",
  ...over,
});

const view = (seed?: (c: QueryClient) => void) =>
  render(() => createElement(RecentlyDeletedLetters), seed);

describe("RecentlyDeletedLetters", () => {
  it("says what the list is and how long a letter stays", () => {
    const html = view(trash([item()]));
    expect(html).toContain("Recently deleted letters");
    expect(html).toContain(
      "A deleted letter stays here for 30 days with its draft post. You can bring both back until then.",
    );
  });

  it("lists each letter with its title, the day it was deleted and the day it goes for good", () => {
    const html = view(trash([item(), item({ id: "ndr_two", title: "" })]));
    expect(html).toContain("This week: fees and bridges");
    expect(html).toContain("Untitled letter");
    expect(html).toContain("Deleted 15 Dec 2026. Deleted for good on 14 Jan 2027.");
  });

  it("has a Restore button with an icon and a word, named for its letter", () => {
    const html = view(trash([item()]));
    expect(html).toContain('aria-label="Restore the letter: This week: fees and bridges"');
    expect(html).toMatch(/<svg[^>]*aria-hidden="true"[^>]*>[\s\S]*?<\/svg>Restore</);
    expect(html).not.toContain("bg-accent ");
  });

  it("has loading, empty and error states", () => {
    expect(view()).toContain("Loading…");
    expect(view(trash([]))).toContain("No deleted letters.");
    const broken = view((c) =>
      c
        .getQueryCache()
        .build(c, { queryKey: ["newsletter-trash"] })
        .setState({
          status: "error",
          error: new ApiProblem("x", "The list did not load.", null),
          fetchStatus: "idle",
        } as never),
    );
    expect(broken).toContain("The list did not load.");
    expect(broken).toContain("Try again");
  });

  it("offers more only when there are more", () => {
    expect(view(trash([item()], "next"))).toContain("Show more");
    expect(view(trash([item()], null))).not.toContain("Show more");
  });

  it("is on the Newsletter writing page after the earlier letters", () => {
    const html = render(() => createElement(NewsletterWriting));
    expect(html.indexOf('id="deleted-letters"')).toBeGreaterThan(
      html.indexOf('id="earlier-letters"'),
    );
  });
});
