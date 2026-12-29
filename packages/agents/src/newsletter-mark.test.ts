import { describe, expect, it } from "vitest";
import { buildLetterDoc, type LetterSource } from "./newsletter";

// Every word of the letter is the agent's, so the editor draws a teal bar beside it until a person
// edits it (D-126).

const sources: LetterSource[] = [
  { id: "pst_one", slug: "one", title: "First post", subtitle: "A sub", text: "Body one." },
  { id: "pst_two", slug: "two", title: "Second post", subtitle: "", text: "Body two." },
];

const answer = {
  title: "T",
  subtitle: "S",
  intro: "Hello.\n\nSecond intro paragraph.",
  blurbs: ["Blurb one.", "Blurb two."],
  outro: "Bye.",
  subjects: ["a", "b", "c", "d", "e"],
  previews: ["a", "b", "c"],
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

describe("buildLetterDoc", () => {
  const letter = buildLetterDoc(answer, sources);

  it("puts the agent mark on every piece of text, links too", () => {
    const all = texts(letter);
    expect(all.length).toBeGreaterThan(6);
    for (const piece of all) {
      expect(
        piece.marks.map((mark) => mark.type),
        piece.text,
      ).toContain("agent");
    }
    const links = all.filter((piece) => piece.marks.some((mark) => mark.type === "link"));
    expect(links.map((piece) => piece.text)).toEqual([
      "First post",
      "Read the full post",
      "Second post",
      "Read the full post",
    ]);
  });
});
