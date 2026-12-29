import { EditorState, TextSelection } from "@tiptap/pm/state";
import { getSchema } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { describe, expect, it } from "vitest";
import { AgentText, agentBlockRanges, showFirstAgentBlock } from "./agent-text";

const schema = getSchema([StarterKit, AgentText]);
const AGENT = { type: "agent" };
const text = (value: string, agent: boolean) => ({
  type: "text",
  text: value,
  ...(agent ? { marks: [AGENT] } : {}),
});
const para = (...parts: ReturnType<typeof text>[]) => ({ type: "paragraph", content: parts });
const state = (...content: unknown[]) =>
  EditorState.create({ doc: schema.nodeFromJSON({ type: "doc", content }) });

describe("agentBlockRanges", () => {
  it("gives the inside of each block that holds agent text, top to bottom", () => {
    const s = state(
      para(text("Mine", false)),
      para(text("Agent one", true)),
      para(text("Agent two", true)),
    );
    const ranges = agentBlockRanges(schema, s.doc);
    expect(ranges.map((r) => s.doc.textBetween(r.from, r.to))).toEqual(["Agent one", "Agent two"]);
    expect(ranges[0]?.from).toBeLessThan(ranges[1]?.from ?? 0);
  });

  it("is empty when the post has no agent text", () => {
    expect(agentBlockRanges(schema, state(para(text("Mine", false))).doc)).toEqual([]);
  });

  it("is empty when the editor does not know the agent mark", () => {
    const bare = getSchema([StarterKit]);
    const doc = bare.nodeFromJSON({ type: "doc", content: [para(text("Words", false))] });
    expect(agentBlockRanges(bare, doc)).toEqual([]);
  });
});

describe("showFirstAgentBlock", () => {
  it("selects the whole first block that holds agent text, not a later one", () => {
    const s = state(
      para(text("Mine", false)),
      para(text("First agent", true)),
      para(text("Second agent", true)),
    );
    const tr = showFirstAgentBlock(s);
    expect(tr).not.toBeNull();
    const next = s.apply(tr as NonNullable<typeof tr>);
    const { from, to } = next.selection;
    expect(next.doc.textBetween(from, to)).toBe("First agent");
    expect(next.selection).toBeInstanceOf(TextSelection);
  });

  it("puts both ends of the selection inside the block's text, not between blocks", () => {
    const s = state(para(text("Mine", false)), para(text("First agent", true)));
    const next = s.apply(
      showFirstAgentBlock(s) as NonNullable<ReturnType<typeof showFirstAgentBlock>>,
    );
    expect(next.selection.$from.parent.isTextblock).toBe(true);
    expect(next.selection.$to.parent.isTextblock).toBe(true);
    expect(next.selection.$from.parent.textContent).toBe("First agent");
  });

  it("finds an agent block inside a list", () => {
    const item = (value: string, agent: boolean) => ({
      type: "listItem",
      content: [para(text(value, agent))],
    });
    const s = state({ type: "bulletList", content: [item("Mine", false), item("Theirs", true)] });
    const next = s.apply(
      showFirstAgentBlock(s) as NonNullable<ReturnType<typeof showFirstAgentBlock>>,
    );
    expect(next.doc.textBetween(next.selection.from, next.selection.to)).toBe("Theirs");
  });

  it("changes no text and keeps the agent mark", () => {
    const s = state(para(text("Agent", true)));
    const tr = showFirstAgentBlock(s);
    expect(tr?.docChanged).toBe(false);
    const next = s.apply(tr as NonNullable<typeof tr>);
    expect(next.doc.eq(s.doc)).toBe(true);
  });

  it("asks the editor to scroll to it", () => {
    const tr = showFirstAgentBlock(state(para(text("Agent", true))));
    expect(tr?.scrolledIntoView).toBe(true);
  });

  it("gives nothing when there is no agent text", () => {
    expect(showFirstAgentBlock(state(para(text("Mine", false))))).toBeNull();
  });
});
