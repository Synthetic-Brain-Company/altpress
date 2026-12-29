import type { Node as ProseNode, Schema } from "@tiptap/pm/model";
import { EditorState, TextSelection } from "@tiptap/pm/state";
import { getSchema } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { describe, expect, it } from "vitest";
import { AGENT_INSERT_META, AgentText, agentTextPlugin, countAgentBlocks } from "./agent-text";

const schema: Schema = getSchema([StarterKit, AgentText]);
const AGENT = { type: "agent" };

function para(text: string, agent: boolean) {
  return {
    type: "paragraph",
    content: [{ type: "text", text, ...(agent ? { marks: [AGENT] } : {}) }],
  };
}

/** Two agent paragraphs with a person's paragraph between them. */
function sample(): ProseNode {
  return schema.nodeFromJSON({
    type: "doc",
    content: [para("Agent one", true), para("Mine", false), para("Agent two", true)],
  });
}

function start(doc: ProseNode): EditorState {
  return EditorState.create({ doc, plugins: [agentTextPlugin(schema.marks.agent as never)] });
}

/** The text of each top-level block that carries the agent mark. */
function agentBlocks(state: EditorState): string[] {
  const found: string[] = [];
  state.doc.forEach((block) => {
    if (
      block.isTextblock &&
      block.rangeHasMark(0, block.content.size, schema.marks.agent as never)
    ) {
      found.push(block.textContent);
    }
  });
  return found;
}

describe("the agent mark in the editor schema", () => {
  it("is accepted in a post, and an unknown mark is not", () => {
    expect(() => sample().check()).not.toThrow();
    expect(() =>
      schema.nodeFromJSON({
        type: "doc",
        content: [
          { type: "paragraph", content: [{ type: "text", text: "x", marks: [{ type: "nope" }] }] },
        ],
      }),
    ).toThrow();
  });

  it("is counted by countAgentBlocks, and not counted in a post of a person's words", () => {
    expect(countAgentBlocks(schema, sample())).toBe(2);
    const plain = schema.nodeFromJSON({ type: "doc", content: [para("Mine", false)] });
    expect(countAgentBlocks(schema, plain)).toBe(0);
  });
});

describe("taking the bar off when a person edits", () => {
  it("clears only the block that was edited, and keeps the other agent block", () => {
    const state = start(sample());
    // Position 4 is inside "Agent one".
    const next = state.apply(state.tr.insertText("X", 4));
    expect(agentBlocks(next)).toEqual(["Agent two"]);
    expect(next.doc.child(0).textContent).toBe("AgeXnt one");
  });

  it("clears the block when a person deletes some of its words", () => {
    const state = start(sample());
    const next = state.apply(state.tr.delete(2, 4));
    expect(agentBlocks(next)).toEqual(["Agent two"]);
  });

  it("keeps every bar when a person edits their own paragraph", () => {
    const state = start(sample());
    // "Agent one" is 11 positions with its tags, so "Mine" starts at 11.
    const next = state.apply(state.tr.insertText("X", 13));
    expect(next.doc.child(1).textContent).toBe("MXine");
    expect(agentBlocks(next)).toEqual(["Agent one", "Agent two"]);
  });

  it("keeps the bar when words are only selected or the cursor moves", () => {
    const state = start(sample());
    const next = state.apply(state.tr.setSelection(TextSelection.create(state.doc, 3, 6)));
    expect(agentBlocks(next)).toEqual(["Agent one", "Agent two"]);
  });

  it("keeps the bar on a block that is next to a new paragraph", () => {
    const state = start(sample());
    const end = state.doc.child(0).nodeSize;
    const next = state.apply(state.tr.insert(end, schema.nodeFromJSON(para("New", false))));
    expect(agentBlocks(next)).toEqual(["Agent one", "Agent two"]);
  });

  it("clears both halves when a person splits an agent block", () => {
    const state = start(sample());
    const next = state.apply(state.tr.split(6));
    expect(next.doc.childCount).toBe(4);
    expect(agentBlocks(next)).toEqual(["Agent two"]);
  });

  it("keeps the bar when the transaction says it puts agent text in", () => {
    const state = start(sample());
    const added = schema.nodeFromJSON(para("From a pack", true));
    const next = state.apply(state.tr.insert(0, added).setMeta(AGENT_INSERT_META, true));
    expect(agentBlocks(next)).toEqual(["From a pack", "Agent one", "Agent two"]);
  });

  it("clears the bar when a person pastes words into an agent block (no flag)", () => {
    const state = start(sample());
    const next = state.apply(state.tr.insertText("pasted", 4));
    expect(agentBlocks(next)).not.toContain("Agent one");
  });

  it("keeps the bar on the rest when a whole block is deleted", () => {
    const state = start(sample());
    const first = state.doc.child(0).nodeSize;
    const second = first + state.doc.child(1).nodeSize;
    const next = state.apply(state.tr.delete(first, second));
    expect(next.doc.childCount).toBe(2);
    expect(agentBlocks(next)).toEqual(["Agent one", "Agent two"]);
  });

  it("finds the edited item inside an agent list, and keeps the other items", () => {
    const item = (text: string) => ({
      type: "listItem",
      content: [para(text, true)],
    });
    const doc = schema.nodeFromJSON({
      type: "doc",
      content: [{ type: "bulletList", content: [item("First fact"), item("Second fact")] }],
    });
    const state = start(doc);
    // Inside "First fact": the list opens at 0, the item at 1, the paragraph at 2.
    const next = state.apply(state.tr.insertText("X", 5));
    const marked: string[] = [];
    next.doc.descendants((node) => {
      if (
        node.isTextblock &&
        node.rangeHasMark(0, node.content.size, schema.marks.agent as never)
      ) {
        marked.push(node.textContent);
      }
    });
    expect(marked).toEqual(["Second fact"]);
  });

  it("follows a change through the steps that come after it in the same transaction", () => {
    const state = start(sample());
    const tr = state.tr.insertText("X", 4);
    // A second step pushes everything down. The first edit must still clear "Agent one".
    tr.insert(0, schema.nodeFromJSON(para("New first line", false)));
    const next = state.apply(tr);
    expect(next.doc.child(0).textContent).toBe("New first line");
    expect(agentBlocks(next)).toEqual(["Agent two"]);
  });
});
