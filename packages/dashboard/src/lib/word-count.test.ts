import { describe, expect, it } from "vitest";
import { countWords, wordStats } from "./word-count";

describe("countWords", () => {
  it("counts words split by spaces and line breaks", () => {
    expect(countWords("One two  three\nfour\n\nfive")).toBe(5);
  });

  it("counts nothing for empty text or only spaces", () => {
    expect(countWords("")).toBe(0);
    expect(countWords("  \n\t ")).toBe(0);
  });

  it("counts words in other scripts the same way", () => {
    expect(countWords("नमस्ते दुनिया")).toBe(2);
  });
});

describe("wordStats", () => {
  it("says 0 words and no reading time for an empty post", () => {
    expect(wordStats(0)).toBe("0 words");
  });

  it("says 1 word for one word", () => {
    expect(wordStats(1)).toBe("1 word · 1 min read");
  });

  it("rounds the reading time up at 230 words a minute", () => {
    expect(wordStats(230)).toBe("230 words · 1 min read");
    expect(wordStats(231)).toBe("231 words · 2 min read");
    expect(wordStats(1500)).toBe("1,500 words · 7 min read");
  });
});
