import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { type TrashItem, type TrashPage, trashApi } from "../lib/trash";
import { EmptyTrash, emptiedMessage } from "./empty-trash";
import { Trash } from "./trash";

afterEach(() => vi.unstubAllGlobals());

const post = (over: Partial<TrashItem> = {}): TrashItem =>
  ({
    id: "pst_one",
    title: "An old post",
    status: "draft",
    deletedAt: "2026-12-15T10:00:00Z",
    purgeAt: "2027-01-14T10:00:00Z",
    ...over,
  }) as TrashItem;

function page(items: TrashItem[]) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, retryOnMount: false } },
  });
  client.setQueryData<TrashPage>(["posts", "trash", null], { data: items, nextCursor: null });
  return renderToString(
    createElement(QueryClientProvider, { client }, createElement(Trash, { onBack: () => {} })),
  ).replaceAll("<!-- -->", "");
}

describe("the Trash page", () => {
  it("has an Empty the trash button when there are posts, named for posts", () => {
    const html = page([post()]);
    expect(html).toContain("Empty the trash");
    expect(html).toContain('aria-label="Empty the trash: deleted posts"');
  });

  it("has no button when the trash is empty", () => {
    const html = page([]);
    expect(html).toContain("The trash is empty");
    expect(html).not.toContain("Empty the trash");
  });

  it("keeps the Restore button and the list", () => {
    const html = page([post()]);
    expect(html).toContain("An old post");
    expect(html).toContain("Restore");
  });
});

describe("EmptyTrash for posts", () => {
  it("asks about posts, and says it cannot be undone", () => {
    const client = new QueryClient();
    const html = renderToString(
      createElement(
        QueryClientProvider,
        { client },
        createElement(EmptyTrash, {
          what: "posts",
          empty: async () => ({ removed: 0, more: false }),
          onEmptied: () => {},
          startConfirming: true,
        }),
      ),
    ).replaceAll("<!-- -->", "");
    expect(html).toContain("Delete all deleted posts for good? You cannot bring them back.");
  });

  it("says posts, with the right word for one and for many", () => {
    expect(emptiedMessage("posts", { removed: 1, more: false })).toBe("1 post deleted for good.");
    expect(emptiedMessage("posts", { removed: 4, more: true })).toBe(
      "4 posts deleted for good. Some are still left. Press the button again.",
    );
  });
});

describe("trashApi.empty", () => {
  it("posts an empty JSON body to the posts route and gives back the answer", async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return new Response(JSON.stringify({ removed: 2, more: false }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    });
    expect(await trashApi.empty()).toEqual({ removed: 2, more: false });
    expect(calls[0]?.url).toBe("/api/v1/posts/trash/empty");
    expect(calls[0]?.init.method).toBe("POST");
    expect(calls[0]?.init.body).toBe("{}");
  });
});
