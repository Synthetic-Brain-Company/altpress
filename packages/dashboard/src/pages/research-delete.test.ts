import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { ResearchPack } from "../lib/research";
import { DeletePack } from "./research";

const pack: ResearchPack = {
  id: "rpk_one",
  question: "What is the fee?",
  summary: "s",
  facts: [],
  unconfirmed: [],
  sources: [],
  createdAt: "2026-12-15T10:00:00Z",
};

function render(startConfirming: boolean) {
  return renderToString(
    createElement(
      QueryClientProvider,
      { client: new QueryClient() },
      createElement(DeletePack, { pack, onDeleted: () => {}, startConfirming }),
    ),
  ).replaceAll("<!-- -->", "");
}

describe("DeletePack", () => {
  it("shows one quiet button first, and no question yet", () => {
    const html = render(false);
    expect(html).toContain("Delete this pack");
    expect(html).not.toContain("for good");
    expect(html).not.toContain("Keep pack");
  });

  it("asks once before it deletes, and says what stays", () => {
    const html = render(true);
    expect(html).toContain("Delete this pack? It goes to the trash for 30 days.");
    expect(html).toContain("After that it is deleted for good.");
    expect(html).toContain("Words you already added to a post stay in the post.");
    expect(html).toContain("Delete pack");
    expect(html).toContain("Keep pack");
    expect(html).not.toContain("Delete this pack<");
  });

  it("is a labelled group and the delete button has an icon and a word", () => {
    const html = render(true);
    expect(html).toContain('aria-label="Confirm delete"');
    expect(html).toMatch(/<svg[^>]*aria-hidden="true"[^>]*>[\s\S]*?<\/svg>Delete pack/);
  });
});
