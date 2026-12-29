import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AgentTextNote } from "./agent-text-note";

const html = () =>
  renderToString(createElement(AgentTextNote, { onAccept: () => {} })).replaceAll("<!-- -->", "");

describe("AgentTextNote", () => {
  it("says what the teal bar means, with an icon and the word Agent", () => {
    const out = html();
    expect(out).toContain("Agent");
    expect(out).toContain(
      "The teal bar marks words an agent wrote. It goes when you edit those words.",
    );
    expect(out).toMatch(/<svg[^>]*aria-hidden="true"/);
  });

  it("has a quiet button that says what it does, with an icon", () => {
    const out = html();
    expect(out).toMatch(/<svg[^>]*aria-hidden="true"[^>]*>[\s\S]*?<\/svg>Accept agent text</);
    expect(out).toContain('type="button"');
    expect(out).not.toContain("bg-accent ");
  });
});
