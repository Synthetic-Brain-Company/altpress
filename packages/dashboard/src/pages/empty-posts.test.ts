import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { EmptyPosts } from "./empty-posts";

// A link needs the router, and the button needs the new-post hook. Neither is started here.
vi.mock("@tanstack/react-router", async () => {
  const { createElement: h } = await import("react");
  return {
    Link: ({ to, className, children }: { to: string; className?: string; children: unknown }) =>
      h("a", { href: to, className }, children as string),
  };
});
vi.mock("../lib/use-new-post", () => ({
  useNewPost: () => ({ isPending: false, isError: false, mutate: () => {} }),
}));

describe("the empty posts page", () => {
  it("offers Import posts as a link to Import and export, not a dead button", () => {
    const html = renderToString(createElement(EmptyPosts)).replaceAll("<!-- -->", "");
    expect(html).toMatch(/<a href="\/data"[^>]*>.*Import posts/s);
    expect(html).not.toContain("disabled=");
  });
});
