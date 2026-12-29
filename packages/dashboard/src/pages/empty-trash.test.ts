import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { EmptyTrash, emptiedMessage } from "./empty-trash";

function view(what: "packs" | "letters", startConfirming = false) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return renderToString(
    createElement(
      QueryClientProvider,
      { client },
      createElement(EmptyTrash, {
        what,
        empty: async () => ({ removed: 0, more: false }),
        onEmptied: () => {},
        startConfirming,
      }),
    ),
  ).replaceAll("<!-- -->", "");
}

describe("EmptyTrash", () => {
  it("starts with a quiet button, an icon and a word, and no question yet", () => {
    const html = view("packs");
    expect(html).toContain("Empty the trash");
    expect(html).toMatch(/<svg[^>]*aria-hidden="true"/);
    expect(html).not.toContain("Confirm empty the trash");
    expect(html).not.toContain("Delete for good");
    // Not an indigo main button: the page already has its own.
    expect(html).not.toContain("bg-accent");
  });

  it("asks once for packs, says it cannot be undone, and names both ways out", () => {
    const html = view("packs", true);
    expect(html).toContain("Delete all deleted packs for good? You cannot bring them back.");
    expect(html).toContain("Delete for good");
    expect(html).toContain("Keep them");
    expect(html).toContain("border-danger-border");
    // The first button is the red one, then the safe one.
    expect(html.indexOf("Delete for good")).toBeLessThan(html.indexOf("Keep them"));
  });

  it("says letters for the letters list", () => {
    expect(view("letters", true)).toContain(
      "Delete all deleted letters for good? You cannot bring them back.",
    );
  });
});

describe("emptiedMessage", () => {
  it("says how many, with the right word for one and for many", () => {
    expect(emptiedMessage("packs", { removed: 1, more: false })).toBe("1 pack deleted for good.");
    expect(emptiedMessage("packs", { removed: 3, more: false })).toBe("3 packs deleted for good.");
    expect(emptiedMessage("letters", { removed: 1, more: false })).toBe(
      "1 letter deleted for good.",
    );
    expect(emptiedMessage("letters", { removed: 2, more: false })).toBe(
      "2 letters deleted for good.",
    );
  });

  it("says when some are still left, and what to do", () => {
    expect(emptiedMessage("packs", { removed: 100, more: true })).toBe(
      "100 packs deleted for good. Some are still left. Press the button again.",
    );
  });

  it("says when there was nothing to delete", () => {
    expect(emptiedMessage("packs", { removed: 0, more: false })).toBe(
      "There was nothing to delete.",
    );
  });
});
