import { type InfiniteData, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { DeletedLetter, DeletedLetterPage } from "../lib/newsletter-writing";
import { newsletterWritingApi } from "../lib/newsletter-writing";
import type { TrashItem as PackItem, TrashPage as PackPage } from "../lib/research";
import { researchApi } from "../lib/research";
import { type TrashItem, type TrashPage, trashApi } from "../lib/trash";
import { DeleteForGood } from "./delete-for-good";
import { RecentlyDeletedLetters } from "./newsletter-writing";
import { ResearchTrash } from "./research";
import { Trash } from "./trash";

vi.mock("@tanstack/react-router", async () => {
  const { createElement: h } = await import("react");
  return {
    Link: ({ to, children }: { to: string; children: unknown }) =>
      h("a", { href: to }, children as string),
  };
});

afterEach(() => vi.unstubAllGlobals());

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

const one = (startConfirming = false) =>
  render(() =>
    createElement(DeleteForGood, {
      name: "An old post",
      remove: async () => {},
      onRemoved: () => {},
      startConfirming,
    }),
  );

describe("DeleteForGood", () => {
  it("starts with a quiet button, an icon, a word and the name for screen readers", () => {
    const html = one();
    expect(html).toContain("Delete for good");
    expect(html).toContain('aria-label="Delete for good: An old post"');
    expect(html).toMatch(/<svg[^>]*aria-hidden="true"/);
    expect(html).not.toContain("Confirm delete for good");
    expect(html).not.toContain("bg-accent");
  });

  it("asks once, says it cannot be undone, and puts the red action first", () => {
    const html = one(true);
    expect(html).toContain("Delete this for good? You cannot bring it back.");
    expect(html).toContain('aria-label="Confirm delete for good: An old post"');
    expect(html).toContain("border-danger-border");
    expect(html.indexOf("Delete for good</button>")).toBeLessThan(html.indexOf("Keep it"));
  });
});

const pack: PackItem = {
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
const post = {
  id: "pst_one",
  title: "An old post",
  status: "draft",
  deletedAt: "2026-12-15T10:00:00Z",
  purgeAt: "2027-01-14T10:00:00Z",
} as TrashItem;

describe("the Delete for good button on each list", () => {
  it("is on each pack, next to Restore", () => {
    const html = render(
      () => createElement(ResearchTrash),
      (c) =>
        c.setQueryData<InfiniteData<PackPage, string | undefined>>(["research-trash"], {
          pages: [
            { items: [pack, { ...pack, id: "rpk_two", question: "Second?" }], nextCursor: null },
          ],
          pageParams: [undefined],
        }),
    );
    expect(html).toContain('aria-label="Delete for good: Why did the bridge close?"');
    expect(html).toContain('aria-label="Delete for good: Second?"');
    expect(html).toContain('aria-label="Restore the pack: Why did the bridge close?"');
  });

  it("is on each letter, next to Restore, and names an untitled letter", () => {
    const html = render(
      () => createElement(RecentlyDeletedLetters),
      (c) =>
        c.setQueryData<InfiniteData<DeletedLetterPage, string | undefined>>(["newsletter-trash"], {
          pages: [{ items: [letter, { ...letter, id: "ndr_two", title: "" }], nextCursor: null }],
          pageParams: [undefined],
        }),
    );
    expect(html).toContain('aria-label="Delete for good: This week"');
    expect(html).toContain('aria-label="Delete for good: Untitled letter"');
    expect(html).toContain('aria-label="Restore the letter: This week"');
  });

  it("is on each post on the Trash page, next to Restore", () => {
    const html = render(
      () => createElement(Trash, { onBack: () => {} }),
      (c) =>
        c.setQueryData<TrashPage>(["posts", "trash", null], { data: [post], nextCursor: null }),
    );
    expect(html).toContain('aria-label="Delete for good: An old post"');
    expect(html).toContain('aria-label="Restore An old post"');
  });
});

describe("the purge calls", () => {
  function fake() {
    const calls: { url: string; init: RequestInit }[] = [];
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return new Response(JSON.stringify({ removed: true }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    });
    return calls;
  }

  it("posts an empty JSON body to the packs route, with the ID made safe for an address", async () => {
    const calls = fake();
    expect(await researchApi.purge("rpk_a/../b")).toEqual({ removed: true });
    expect(calls[0]?.url).toBe("/api/v1/research/rpk_a%2F..%2Fb/purge");
    expect(calls[0]?.init.method).toBe("POST");
    expect(calls[0]?.init.body).toBe("{}");
  });

  it("posts an empty JSON body to the letters route", async () => {
    const calls = fake();
    await newsletterWritingApi.purge("ndr_one");
    expect(calls[0]?.url).toBe("/api/v1/newsletter-drafts/ndr_one/purge");
    expect(calls[0]?.init.method).toBe("POST");
    expect(calls[0]?.init.body).toBe("{}");
  });

  it("posts an empty JSON body to the posts route", async () => {
    const calls = fake();
    await trashApi.purge("pst_one");
    expect(calls[0]?.url).toBe("/api/v1/posts/pst_one/purge");
    expect(calls[0]?.init.method).toBe("POST");
    expect(calls[0]?.init.body).toBe("{}");
  });
});
