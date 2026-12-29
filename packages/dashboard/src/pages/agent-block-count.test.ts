import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AgentTextNote, publishWarning } from "./agent-text-note";

const warn = (blocks: number) =>
  renderToString(
    createElement(AgentTextNote, { onAccept: () => {}, blocks, publishing: true }),
  ).replaceAll("<!-- -->", "");

describe("publishWarning", () => {
  it("says one part, in the singular", () => {
    expect(publishWarning(1)).toBe(
      "1 part of this post still has words an agent wrote. Read it before you publish. Accept it if it is fine.",
    );
  });

  it("says the number for many parts, in the plural", () => {
    expect(publishWarning(2)).toBe(
      "2 parts of this post still have words an agent wrote. Read them before you publish. Accept them if they are fine.",
    );
    expect(publishWarning(14)).toContain("14 parts of this post still have words an agent wrote.");
  });
});

describe("the warning in the editor line", () => {
  it("shows the count it was given", () => {
    expect(warn(3)).toContain("3 parts of this post");
    expect(warn(1)).toContain("1 part of this post");
  });

  it("does not show the count in the quiet line", () => {
    const quiet = renderToString(
      createElement(AgentTextNote, { onAccept: () => {}, blocks: 3 }),
    ).replaceAll("<!-- -->", "");
    expect(quiet).not.toContain("3 parts");
    expect(quiet).toContain("The teal bar marks words an agent wrote.");
  });
});
