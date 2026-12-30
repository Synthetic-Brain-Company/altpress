import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AgentTextNote, publishWarning } from "./agent-text-note";

const warn = (blocks: number) =>
  renderToString(
    createElement(AgentTextNote, {
      onAccept: () => {},
      onShowFirst: () => {},
      onNext: () => {},
      onPrevious: () => {},
      blocks,
      publishing: true,
    }),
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
      createElement(AgentTextNote, {
        onAccept: () => {},
        onShowFirst: () => {},
        onNext: () => {},
        onPrevious: () => {},
        blocks: 3,
      }),
    ).replaceAll("<!-- -->", "");
    expect(quiet).not.toContain("3 parts");
    expect(quiet).toContain("The teal bar marks words an agent wrote.");
  });
});

describe("the Show button in the warning", () => {
  it("says 'Show the first one' for many parts, with an icon", () => {
    const out = warn(3);
    expect(out).toMatch(/<svg[^>]*aria-hidden="true"[^>]*>[\s\S]*?<\/svg>Show the first one</);
  });

  it("says 'Show it' for one part", () => {
    expect(warn(1)).toContain("Show it<");
    expect(warn(1)).not.toContain("Show the first one");
  });

  it("comes before the Accept button, which stays", () => {
    const out = warn(2);
    expect(out.indexOf("Show the first one")).toBeLessThan(out.indexOf("Accept agent text"));
  });

  it("is not in the quiet line", () => {
    const quiet = renderToString(
      createElement(AgentTextNote, {
        onAccept: () => {},
        onShowFirst: () => {},
        onNext: () => {},
        onPrevious: () => {},
        blocks: 3,
      }),
    ).replaceAll("<!-- -->", "");
    expect(quiet).not.toContain("Show the first one");
    expect(quiet).not.toContain("Show it<");
  });
});

describe("the Previous and Next buttons in the warning", () => {
  it("show for two or more parts, with icons, words and names for screen readers", () => {
    const out = warn(3);
    expect(out).toContain('aria-label="Previous part with agent text"');
    expect(out).toContain('aria-label="Next part with agent text"');
    expect(out).toMatch(/<svg[^>]*aria-hidden="true"[^>]*>[\s\S]*?<\/svg>Previous</);
    expect(out).toMatch(/<svg[^>]*aria-hidden="true"[^>]*>[\s\S]*?<\/svg>Next</);
  });

  it("do not show for one part, where there is nowhere to go", () => {
    const out = warn(1);
    expect(out).not.toContain("Previous");
    expect(out).not.toContain("Next");
  });

  it("come after 'Show the first one' and before Accept, with Previous first", () => {
    const out = warn(2);
    const at = (text: string) => out.indexOf(text);
    expect(at("Show the first one")).toBeLessThan(at("Previous</button>"));
    expect(at("Previous</button>")).toBeLessThan(at("Next</button>"));
    expect(at("Next</button>")).toBeLessThan(at("Accept agent text"));
  });

  it("are not in the quiet line", () => {
    const quiet = renderToString(
      createElement(AgentTextNote, {
        onAccept: () => {},
        onShowFirst: () => {},
        onNext: () => {},
        onPrevious: () => {},
        blocks: 3,
      }),
    ).replaceAll("<!-- -->", "");
    expect(quiet).not.toContain("Previous");
    expect(quiet).not.toContain("Next");
  });
});

describe("the position in the warning", () => {
  const withPosition = (blocks: number, position: number) =>
    renderToString(
      createElement(AgentTextNote, {
        onAccept: () => {},
        onShowFirst: () => {},
        onNext: () => {},
        onPrevious: () => {},
        blocks,
        position,
        publishing: true,
      }),
    ).replaceAll("<!-- -->", "");

  it("says 'Part 2 of 3' when the cursor is in the second of three parts", () => {
    expect(withPosition(3, 2)).toContain("Part 2 of 3");
    expect(withPosition(4, 4)).toContain("Part 4 of 4");
    expect(withPosition(3, 1)).toContain("Part 1 of 3");
  });

  it("sits between Previous and Next, and is read out when it changes", () => {
    const out = withPosition(3, 2);
    expect(out.indexOf("Previous</button>")).toBeLessThan(out.indexOf("Part 2 of 3"));
    expect(out.indexOf("Part 2 of 3")).toBeLessThan(out.indexOf("Next</button>"));
    expect(out).toContain('aria-live="polite"');
  });

  it("says nothing when the cursor is not in a part with agent text", () => {
    expect(withPosition(3, 0)).not.toContain("Part ");
    expect(warn(3)).not.toContain("Part ");
  });

  it("says nothing for a single part, where it would only say 1 of 1", () => {
    expect(withPosition(1, 1)).not.toContain("Part ");
  });

  it("is not in the quiet line", () => {
    const quiet = renderToString(
      createElement(AgentTextNote, {
        onAccept: () => {},
        onShowFirst: () => {},
        onNext: () => {},
        onPrevious: () => {},
        blocks: 3,
        position: 2,
      }),
    ).replaceAll("<!-- -->", "");
    expect(quiet).not.toContain("Part 2 of 3");
  });
});
