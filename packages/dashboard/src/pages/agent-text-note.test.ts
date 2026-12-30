import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AgentTextNote } from "./agent-text-note";

const html = () =>
  renderToString(
    createElement(AgentTextNote, {
      onAccept: () => {},
      onShowFirst: () => {},
      onNext: () => {},
      onPrevious: () => {},
      blocks: 2,
    }),
  ).replaceAll("<!-- -->", "");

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

describe("AgentTextNote at the last step before publishing", () => {
  const warn = () =>
    renderToString(
      createElement(AgentTextNote, {
        onAccept: () => {},
        onShowFirst: () => {},
        onNext: () => {},
        onPrevious: () => {},
        blocks: 2,
        publishing: true,
      }),
    ).replaceAll("<!-- -->", "");

  it("warns in plain words, with the icon and the word Agent", () => {
    const out = warn();
    expect(out).toContain(
      "2 parts of this post still have words an agent wrote. Read them before you publish. Accept them if they are fine.",
    );
    expect(out).toContain("Agent");
    expect(out).toMatch(/<svg[^>]*aria-hidden="true"/);
    expect(out).toContain('role="status"');
  });

  it("keeps the Accept button, so the writer can act right there", () => {
    expect(warn()).toContain("Accept agent text");
  });

  it("is a box with a border and a tint, not colour alone", () => {
    const out = warn();
    expect(out).toContain("border-agent-solid");
    expect(out).toContain("bg-agent-tint");
  });

  it("does not warn when the writer is not about to publish", () => {
    const out = html();
    expect(out).not.toContain("Read them before you publish");
    expect(out).not.toContain('role="status"');
    expect(out).not.toContain("bg-agent-tint");
  });
});
