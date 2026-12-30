import { EditorState } from "@tiptap/pm/state";
import { getSchema } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { describe, expect, it } from "vitest";
import {
  AgentText,
  agentBlockPosition,
  agentBlockRanges,
  showNeighbourAgentBlock,
} from "./agent-text";

const schema = getSchema([StarterKit, AgentText]);
const para = (value: string, agent: boolean) => ({
  type: "paragraph",
  content: [{ type: "text", text: value, ...(agent ? { marks: [{ type: "agent" }] } : {}) }],
});
// Mine, A1, Mine, A2, Mine, A3
const state = () =>
  EditorState.create({
    doc: schema.nodeFromJSON({
      type: "doc",
      content: [
        para("Mine one", false),
        para("A1", true),
        para("Mine two", false),
        para("A2", true),
        para("Mine three", false),
        para("A3", true),
      ],
    }),
  });

/** The position at `offset` letters into the block whose text is `where`. */
function at(s: EditorState, where: string, offset = 0): number {
  let found = -1;
  s.doc.descendants((node, pos) => {
    if (found < 0 && node.isTextblock && node.textContent === where) found = pos + 1 + offset;
    return found < 0;
  });
  return found;
}

describe("agentBlockPosition", () => {
  it("counts the parts with agent text from the top, from 1", () => {
    const s = state();
    expect(agentBlockPosition(schema, s.doc, at(s, "A1"))).toBe(1);
    expect(agentBlockPosition(schema, s.doc, at(s, "A2"))).toBe(2);
    expect(agentBlockPosition(schema, s.doc, at(s, "A3"))).toBe(3);
  });

  it("counts a cursor in the middle or at the very end of a part", () => {
    const s = state();
    expect(agentBlockPosition(schema, s.doc, at(s, "A2", 1))).toBe(2);
    expect(agentBlockPosition(schema, s.doc, at(s, "A2", 2))).toBe(2);
  });

  it("is 0 when the cursor is in the writer's own text", () => {
    const s = state();
    expect(agentBlockPosition(schema, s.doc, at(s, "Mine one"))).toBe(0);
    expect(agentBlockPosition(schema, s.doc, at(s, "Mine two", 3))).toBe(0);
    expect(agentBlockPosition(schema, s.doc, at(s, "Mine three", 10))).toBe(0);
  });

  it("is 0 when there is no agent text", () => {
    const none = EditorState.create({
      doc: schema.nodeFromJSON({ type: "doc", content: [para("Mine", false)] }),
    });
    expect(agentBlockPosition(schema, none.doc, 1)).toBe(0);
  });

  it("follows the Previous and Next buttons through every part, round the ends", () => {
    let s = state();
    const seen: number[] = [];
    for (let i = 0; i < 4; i += 1) {
      s = s.apply(
        showNeighbourAgentBlock(s, "next") as NonNullable<
          ReturnType<typeof showNeighbourAgentBlock>
        >,
      );
      seen.push(agentBlockPosition(schema, s.doc, s.selection.from));
    }
    expect(seen).toEqual([1, 2, 3, 1]);
    s = s.apply(
      showNeighbourAgentBlock(s, "previous") as NonNullable<
        ReturnType<typeof showNeighbourAgentBlock>
      >,
    );
    expect(agentBlockPosition(schema, s.doc, s.selection.from)).toBe(3);
  });

  it("never gives more than the count of parts", () => {
    const s = state();
    const count = agentBlockRanges(schema, s.doc).length;
    for (let pos = 0; pos <= s.doc.content.size; pos += 1) {
      expect(agentBlockPosition(schema, s.doc, pos)).toBeLessThanOrEqual(count);
    }
  });
});
