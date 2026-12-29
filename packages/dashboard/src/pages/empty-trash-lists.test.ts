import { type InfiniteData, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { DeletedLetter, DeletedLetterPage } from "../lib/newsletter-writing";
import type { TrashItem, TrashPage } from "../lib/research";
import { RecentlyDeletedLetters } from "./newsletter-writing";
import { ResearchTrash } from "./research";

vi.mock("@tanstack/react-router", async () => {
  const { createElement: h } = await import("react");
  return {
    Link: ({ to, children }: { to: string; children: unknown }) =>
      h("a", { href: to }, children as string),
  };
});

function render(node: () => ReturnType<typeof createElement>, seed: (c: QueryClient) => void) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, retryOnMount: false } },
  });
  seed(client);
  return renderToString(createElement(QueryClientProvider, { client }, node())).replaceAll(
    "<!-- -->",
    "",
  );
}

const pack: TrashItem = {
  id: "rpk_one",
  question: "Why did the bridge close?",
  summary: "S.",
  createdAt: "2026-12-01T10:00:00Z",
  deletedAt: "2026-12-15T10:00:00Z",
  purgeAt: "2027-01-14T10:00:00Z",
};
const letter: DeletedLetter = {
  id: "ndr_one",
  postId: "pst_one",
  title: "This week",
  createdAt: "2026-12-01T10:00:00Z",
  deletedAt: "2026-12-15T10:00:00Z",
  purgeAt: "2027-01-14T10:00:00Z",
};

const packs = (items: TrashItem[]) =>
  render(
    () => createElement(ResearchTrash),
    (c) =>
      c.setQueryData<InfiniteData<TrashPage, string | undefined>>(["research-trash"], {
        pages: [{ items, nextCursor: null }],
        pageParams: [undefined],
      }),
  );
const letters = (items: DeletedLetter[]) =>
  render(
    () => createElement(RecentlyDeletedLetters),
    (c) =>
      c.setQueryData<InfiniteData<DeletedLetterPage, string | undefined>>(["newsletter-trash"], {
        pages: [{ items, nextCursor: null }],
        pageParams: [undefined],
      }),
  );

describe("the Empty the trash button on the two lists", () => {
  it("shows on the packs list when it has packs, and not when it is empty", () => {
    expect(packs([pack])).toContain("Empty the trash");
    expect(packs([pack])).toContain('aria-label="Empty the trash: deleted packs"');
    expect(packs([])).not.toContain("Empty the trash");
  });

  it("shows on the letters list when it has letters, and not when it is empty", () => {
    expect(letters([letter])).toContain("Empty the trash");
    expect(letters([letter])).toContain('aria-label="Empty the trash: deleted letters"');
    expect(letters([])).not.toContain("Empty the trash");
  });

  it("is not shown while the list is loading", () => {
    const loading = render(
      () => createElement(ResearchTrash),
      () => {},
    );
    expect(loading).toContain("Loading");
    expect(loading).not.toContain("Empty the trash");
  });
});
