import { describe, expect, it } from "vitest";
import { buildLetterDoc, type LetterSource, readLetterAnswer } from "./newsletter";

const good = {
  title: "This week",
  subtitle: "Two stories",
  intro: "Hello.\n\nHere is the news.",
  items: [
    { n: 1, blurb: "About the first." },
    { n: 2, blurb: "About the second." },
  ],
  outro: "Bye.",
  subjects: ["A", "B", "C", "D", "E"],
  previews: ["P1", "P2", "P3"],
};

const sources: LetterSource[] = [
  { id: "pst_1", title: "First", subtitle: "First sub", slug: "first", text: "x" },
  { id: "pst_2", title: "Second", subtitle: "", slug: "second", text: "y" },
];

function textOf(node: unknown): string {
  const n = node as { text?: string; content?: unknown[] };
  return n.text ?? (n.content ?? []).map(textOf).join("");
}

describe("readLetterAnswer", () => {
  it("reads a good answer, also inside a code fence or after a sentence", () => {
    const json = JSON.stringify(good);
    for (const answer of [json, `\`\`\`json\n${json}\n\`\`\``, `Here you go: ${json} Done.`]) {
      const read = readLetterAnswer(answer, 2);
      expect(read).toMatchObject({
        title: "This week",
        subtitle: "Two stories",
        outro: "Bye.",
        subjects: ["A", "B", "C", "D", "E"],
        previews: ["P1", "P2", "P3"],
        blurbs: ["About the first.", "About the second."],
      });
    }
  });

  it("refuses an answer that is not JSON, or has no title, intro, 3 subjects or preview", () => {
    expect(readLetterAnswer("no json here", 2)).toBeNull();
    expect(readLetterAnswer("{ not json }", 2)).toBeNull();
    expect(readLetterAnswer(JSON.stringify({ ...good, title: " " }), 2)).toBeNull();
    expect(readLetterAnswer(JSON.stringify({ ...good, intro: "" }), 2)).toBeNull();
    expect(readLetterAnswer(JSON.stringify({ ...good, subjects: ["A", "B"] }), 2)).toBeNull();
    expect(readLetterAnswer(JSON.stringify({ ...good, previews: [] }), 2)).toBeNull();
    expect(readLetterAnswer(JSON.stringify({ ...good, subjects: "A" }), 2)).toBeNull();
  });

  it("keeps at most 5 subjects and 3 previews, without repeats", () => {
    const read = readLetterAnswer(
      JSON.stringify({
        ...good,
        subjects: ["A", "A", "B", "C", "D", "E", "F", "G"],
        previews: ["P", "P", "Q", "R", "S"],
      }),
      2,
    );
    expect(read?.subjects).toEqual(["A", "B", "C", "D", "E"]);
    expect(read?.previews).toEqual(["P", "Q", "R"]);
  });

  it("uses a blurb only for a real post number, and the first one for a number given twice", () => {
    const read = readLetterAnswer(
      JSON.stringify({
        ...good,
        items: [
          { n: 2, blurb: "Second." },
          { n: 2, blurb: "Again." },
          { n: 0, blurb: "Zero." },
          { n: 3, blurb: "Three." },
          { n: 1.5, blurb: "Half." },
          { n: 1, blurb: "  " },
        ],
      }),
      2,
    );
    expect(read?.blurbs).toEqual([null, "Second."]);
  });

  it("cuts long text and tolerates a missing subtitle and outro", () => {
    const read = readLetterAnswer(
      JSON.stringify({
        ...good,
        subtitle: undefined,
        outro: undefined,
        title: "T".repeat(500),
        subjects: ["S".repeat(400), "B", "C"],
      }),
      2,
    );
    expect(read?.title).toHaveLength(200);
    expect(read?.subjects[0]).toHaveLength(150);
    expect(read?.subtitle).toBe("");
    expect(read?.outro).toBe("");
  });
});

describe("buildLetterDoc", () => {
  const read = readLetterAnswer(JSON.stringify(good), 2);

  it("makes the intro, a heading with a link and a blurb for each post, and the outro", () => {
    const doc = buildLetterDoc(read as NonNullable<typeof read>, sources) as {
      content: { type: string }[];
    };
    expect(doc.content.map((node) => node.type)).toEqual([
      "paragraph",
      "paragraph",
      "heading",
      "paragraph",
      "paragraph",
      "heading",
      "paragraph",
      "paragraph",
      "paragraph",
    ]);
    expect(doc.content.map(textOf)).toEqual([
      "Hello.",
      "Here is the news.",
      "First",
      "About the first.",
      "Read the full post",
      "Second",
      "About the second.",
      "Read the full post",
      "Bye.",
    ]);
  });

  it("makes the links itself from the post's address", () => {
    const json = JSON.stringify(buildLetterDoc(read as NonNullable<typeof read>, sources));
    expect(json).toContain('"href":"/first"');
    expect(json).toContain('"href":"/second"');
    expect(json.match(/"href"/g)).toHaveLength(4);
  });

  it("never lets the model's text become a link", () => {
    const sneaky = readLetterAnswer(
      JSON.stringify({ ...good, intro: "See [here](https://evil.example) now." }),
      2,
    );
    const json = JSON.stringify(buildLetterDoc(sneaky as NonNullable<typeof sneaky>, sources));
    expect(json).not.toContain('evil.example"');
    expect(json.match(/"href"/g)).toHaveLength(4);
  });

  it("uses the post's own subtitle when the model gave no blurb, and nothing if it has none", () => {
    const skipped = readLetterAnswer(JSON.stringify({ ...good, items: [] }), 2);
    const doc = buildLetterDoc(skipped as NonNullable<typeof skipped>, sources);
    const lines = (doc as { content: unknown[] }).content.map(textOf);
    expect(lines).toContain("First sub");
    expect(lines).toContain("Second");
    expect(lines.filter((line) => line === "Read the full post")).toHaveLength(2);
  });

  it("leaves out an empty outro", () => {
    const none = readLetterAnswer(JSON.stringify({ ...good, outro: "" }), 2);
    const lines = (
      buildLetterDoc(none as NonNullable<typeof none>, sources) as {
        content: unknown[];
      }
    ).content.map(textOf);
    expect(lines.at(-1)).toBe("Read the full post");
  });
});
