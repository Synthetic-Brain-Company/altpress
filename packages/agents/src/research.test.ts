import { describe, expect, it } from "vitest";
import { readPackAnswer } from "./research";

const good = {
  summary: "The fee is 0.3 percent.",
  facts: [{ text: "The fee starts in March.", sources: [1, 2] }],
  unconfirmed: ["The fee may change."],
};

describe("readPackAnswer", () => {
  it("reads a plain answer", () => {
    expect(readPackAnswer(JSON.stringify(good))).toEqual(good);
  });

  it("reads an answer inside a code fence or after a sentence", () => {
    expect(readPackAnswer(`Here it is:\n\`\`\`json\n${JSON.stringify(good)}\n\`\`\``)).toEqual(
      good,
    );
    expect(readPackAnswer(`Sure. ${JSON.stringify(good)} Done.`)).toEqual(good);
  });

  it("refuses an answer that is not the shape", () => {
    for (const bad of [
      "",
      "no json here",
      "{",
      "}{",
      "{not json}",
      JSON.stringify({ facts: [] }),
      JSON.stringify({ summary: "  ", facts: [] }),
      JSON.stringify({ summary: "ok", facts: "many" }),
      JSON.stringify({ summary: 5, facts: [] }),
    ]) {
      expect(readPackAnswer(bad), bad).toBeNull();
    }
  });

  it("drops a fact with no text and keeps only whole numbers as sources", () => {
    const answer = {
      summary: "S",
      facts: [
        { text: "", sources: [1] },
        { sources: [1] },
        { text: "Kept.", sources: [1, "2", 1.5, null, 3] },
        { text: "No list." },
      ],
    };
    expect(readPackAnswer(JSON.stringify(answer))).toEqual({
      summary: "S",
      facts: [
        { text: "Kept.", sources: [1, 3] },
        { text: "No list.", sources: [] },
      ],
      unconfirmed: [],
    });
  });

  it("limits the size of everything", () => {
    const answer = {
      summary: "s".repeat(5000),
      facts: Array.from({ length: 40 }, (_, n) => ({ text: `f${n}`.repeat(300), sources: [1] })),
      unconfirmed: Array.from({ length: 30 }, (_, n) => `u${n}`),
    };
    const read = readPackAnswer(JSON.stringify(answer));
    expect(read?.summary).toHaveLength(2000);
    expect(read?.facts).toHaveLength(20);
    expect(read?.facts[0]?.text.length).toBeLessThanOrEqual(500);
    expect(read?.unconfirmed).toHaveLength(10);
  });

  it("ignores an unconfirmed entry that is not text", () => {
    const read = readPackAnswer(
      JSON.stringify({ summary: "S", facts: [], unconfirmed: ["a", 3, "", null, "b"] }),
    );
    expect(read?.unconfirmed).toEqual(["a", "b"]);
  });
});
