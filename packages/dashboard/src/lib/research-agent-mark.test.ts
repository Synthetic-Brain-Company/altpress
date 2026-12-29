import { describe, expect, it } from "vitest";
import { packToNodes, type ResearchPack } from "./research";

// Words from a research pack are the agent's, so each carries the `agent` mark (D-126).

const pack: ResearchPack = {
  id: "rpk_one",
  question: "Why did the bridge close?",
  summary: "A summary.",
  facts: [{ text: "The bridge closed on 3 May.", sources: [1, 2] }],
  unconfirmed: [],
  sources: [
    { n: 1, url: "https://example.com/a", title: "Bridge news", publishedDate: "2026-12-01" },
    { n: 2, url: "https://other.org/b", title: "", publishedDate: "" },
  ],
  createdAt: "2026-12-15T10:00:00Z",
};

function texts(node: unknown): { text: string; marks: { type: string }[] }[] {
  const n = node as {
    type: string;
    text?: string;
    marks?: { type: string }[];
    content?: unknown[];
  };
  if (n.type === "text") return [{ text: n.text ?? "", marks: n.marks ?? [] }];
  return (n.content ?? []).flatMap(texts);
}

describe("packToNodes and the agent mark", () => {
  it("puts the mark on every piece of text: facts, links, the Sources heading and its lines", () => {
    const all = packToNodes(pack).flatMap(texts);
    expect(all.map((piece) => piece.text)).toContain("Sources");
    expect(all.length).toBeGreaterThan(5);
    for (const piece of all) {
      expect(
        piece.marks.map((mark) => mark.type),
        piece.text,
      ).toContain("agent");
    }
  });

  it("keeps the link mark next to it, so the links still work", () => {
    const linked = packToNodes(pack)
      .flatMap(texts)
      .filter((piece) => piece.marks.some((mark) => mark.type === "link"));
    expect(linked.length).toBeGreaterThan(0);
    for (const piece of linked) expect(piece.marks).toHaveLength(2);
  });
});
