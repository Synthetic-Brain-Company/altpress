import { getSchema } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { describe, expect, it } from "vitest";
import { AgentText } from "./agent-text";
import { packToNodes, type ResearchPack } from "./research";

const pack: ResearchPack = {
  id: "rpk_one",
  question: "Why did the bridge close?",
  summary: "A summary the agent wrote.",
  facts: [
    { text: "The bridge closed on 3 May.", sources: [1, 2] },
    { text: "Repairs cost 4 million.", sources: [2] },
  ],
  unconfirmed: ["It will reopen in June."],
  sources: [
    { n: 1, url: "https://www.example.com/a", title: "Bridge news", publishedDate: "2026-12-01" },
    { n: 2, url: "https://other.org/b", title: "", publishedDate: "" },
    { n: 3, url: "https://never-used.org/c", title: "Unused", publishedDate: "" },
  ],
  createdAt: "2026-12-15T10:00:00Z",
};

function textOf(node: unknown): string {
  const n = node as { text?: string; content?: unknown[] };
  return n.text ?? (n.content ?? []).map(textOf).join("");
}

function links(node: unknown): string[] {
  const n = node as { marks?: { type: string; attrs: { href: string } }[]; content?: unknown[] };
  return [
    ...(n.marks ?? []).filter((m) => m.type === "link").map((m) => m.attrs.href),
    ...(n.content ?? []).flatMap(links),
  ];
}

describe("packToNodes", () => {
  const nodes = packToNodes(pack);

  it("makes blocks that the editor accepts", () => {
    const schema = getSchema([StarterKit, AgentText]);
    expect(() => schema.nodeFromJSON({ type: "doc", content: nodes }).check()).not.toThrow();
  });

  it("writes each fact as a bullet with numbered links", () => {
    const list = nodes[0] as { type: string; content: unknown[] };
    expect(list.type).toBe("bulletList");
    expect(list.content.map(textOf)).toEqual([
      "The bridge closed on 3 May. [1] [2]",
      "Repairs cost 4 million. [2]",
    ]);
    expect(links(list.content[0])).toEqual(["https://www.example.com/a", "https://other.org/b"]);
  });

  it("adds a Sources heading and only the sources a fact uses", () => {
    expect(nodes[1]).toMatchObject({ type: "heading", attrs: { level: 3 } });
    expect(textOf(nodes[1])).toBe("Sources");
    expect(nodes.slice(2).map(textOf)).toEqual([
      "[1] Bridge news (example.com, 1 Dec 2026)",
      "[2] other.org (other.org)",
    ]);
  });

  it("leaves out the summary and the claims it could not confirm", () => {
    const all = JSON.stringify(nodes);
    expect(all).not.toContain("A summary the agent wrote");
    expect(all).not.toContain("reopen in June");
  });

  it("never links an address that is not http or https", () => {
    const bad = {
      ...pack,
      sources: [{ n: 1, url: "javascript:alert(1)", title: "Bad", publishedDate: "" }],
      facts: [{ text: "A fact.", sources: [1] }],
    };
    expect(JSON.stringify(packToNodes(bad))).not.toContain("javascript");
    expect(textOf(packToNodes(bad)[0])).toBe("A fact. [1]");
  });

  it("adds no empty brackets for a source with no site and no date", () => {
    const odd = {
      ...pack,
      sources: [{ n: 1, url: "not an address", title: "Odd", publishedDate: "" }],
      facts: [{ text: "A fact.", sources: [1] }],
    };
    expect(textOf(packToNodes(odd)[2])).toBe("[1] Odd");
  });

  it("gives nothing for a pack with no fact", () => {
    expect(packToNodes({ ...pack, facts: [] })).toEqual([]);
    expect(packToNodes({ ...pack, facts: [{ text: "   ", sources: [1] }] })).toEqual([]);
  });

  it("keeps a fact whose source number does not exist, without a link", () => {
    const odd = { ...pack, facts: [{ text: "Alone.", sources: [9] }] };
    const out = packToNodes(odd);
    expect(textOf(out[0])).toBe("Alone.");
    expect(out.length).toBe(2);
  });
});
