import { EditorState, TextSelection } from "@tiptap/pm/state";
import { getSchema } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { describe, expect, it } from "vitest";
import { AgentText, showNeighbourAgentBlock } from "./agent-text";

const schema = getSchema([StarterKit, AgentText]);
const text = (value: string, agent: boolean) => ({
  type: "text",
  text: value,
  ...(agent ? { marks: [{ type: "agent" }] } : {}),
});
const para = (value: string, agent: boolean) => ({
  type: "paragraph",
  content: [text(value, agent)],
});
// Mine, A1, Mine, A2, Mine, A3
const post = () =>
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

/** Puts a cursor at the start of the first block whose text is `where`. */
function cursorIn(state: EditorState, where: string, offset = 0): EditorState {
  let at = -1;
  state.doc.descendants((node, pos) => {
    if (at < 0 && node.isTextblock && node.textContent === where) at = pos + 1 + offset;
    return at < 0;
  });
  return state.apply(state.tr.setSelection(TextSelection.create(state.doc, at)));
}

/** Selects the whole text of the first block whose text is `where`, as the Show buttons do. */
function selectBlock(state: EditorState, where: string): EditorState {
  const start = cursorIn(state, where).selection.from;
  return state.apply(
    state.tr.setSelection(TextSelection.create(state.doc, start, start + where.length)),
  );
}

function go(state: EditorState, direction: "next" | "previous"): string | null {
  const tr = showNeighbourAgentBlock(state, direction);
  if (!tr) return null;
  const next = state.apply(tr);
  return next.doc.textBetween(next.selection.from, next.selection.to);
}

describe("showNeighbourAgentBlock, next", () => {
  it("goes to the first agent block after the cursor", () => {
    expect(go(cursorIn(post(), "Mine one"), "next")).toBe("A1");
    expect(go(cursorIn(post(), "Mine two"), "next")).toBe("A2");
  });

  it("goes from one agent block to the one below it, also when the block is selected", () => {
    expect(go(cursorIn(post(), "A1"), "next")).toBe("A2");
    expect(go(selectBlock(post(), "A1"), "next")).toBe("A2");
    expect(go(selectBlock(post(), "A2"), "next")).toBe("A3");
  });

  it("goes round to the first one after the last", () => {
    expect(go(cursorIn(post(), "A3"), "next")).toBe("A1");
    expect(go(cursorIn(post(), "A3", 1), "next")).toBe("A1");
  });

  it("goes to the next block from the middle of a block, not back to its own", () => {
    expect(go(cursorIn(post(), "A2", 1), "next")).toBe("A3");
  });
});

describe("showNeighbourAgentBlock, previous", () => {
  it("goes to the last agent block before the cursor", () => {
    expect(go(cursorIn(post(), "Mine three"), "previous")).toBe("A2");
    expect(go(cursorIn(post(), "Mine two"), "previous")).toBe("A1");
  });

  it("goes from one agent block to the one above it", () => {
    expect(go(cursorIn(post(), "A3"), "previous")).toBe("A2");
    expect(go(cursorIn(post(), "A2"), "previous")).toBe("A1");
    expect(go(selectBlock(post(), "A3"), "previous")).toBe("A2");
    expect(go(selectBlock(post(), "A2"), "previous")).toBe("A1");
  });

  it("goes to the one above from the middle of a block, not back to its own", () => {
    expect(go(cursorIn(post(), "A2", 1), "previous")).toBe("A1");
  });

  it("goes to the one above when the cursor is at the very end of a block", () => {
    expect(go(cursorIn(post(), "A2", 2), "previous")).toBe("A1");
    expect(go(cursorIn(post(), "A2", 2), "next")).toBe("A3");
  });

  it("goes round to the last one before the first", () => {
    expect(go(cursorIn(post(), "A1"), "previous")).toBe("A3");
    expect(go(cursorIn(post(), "Mine one"), "previous")).toBe("A3");
  });
});

describe("showNeighbourAgentBlock, either way", () => {
  it("stays on the one block when there is only one", () => {
    const one = EditorState.create({
      doc: schema.nodeFromJSON({
        type: "doc",
        content: [para("Mine", false), para("Only", true)],
      }),
    });
    expect(go(one, "next")).toBe("Only");
    expect(go(one, "previous")).toBe("Only");
  });

  it("gives nothing when there is no agent text", () => {
    const none = EditorState.create({
      doc: schema.nodeFromJSON({ type: "doc", content: [para("Mine", false)] }),
    });
    expect(showNeighbourAgentBlock(none, "next")).toBeNull();
    expect(showNeighbourAgentBlock(none, "previous")).toBeNull();
  });

  it("changes no text and asks the editor to scroll", () => {
    const s = post();
    for (const direction of ["next", "previous"] as const) {
      const tr = showNeighbourAgentBlock(s, direction);
      expect(tr?.docChanged).toBe(false);
      expect(tr?.scrolledIntoView).toBe(true);
      expect(s.apply(tr as NonNullable<typeof tr>).doc.eq(s.doc)).toBe(true);
    }
  });

  it("walks through every agent block in order and back", () => {
    let s = cursorIn(post(), "Mine one");
    const seen: (string | null)[] = [];
    for (let i = 0; i < 4; i += 1) {
      const tr = showNeighbourAgentBlock(s, "next");
      s = s.apply(tr as NonNullable<typeof tr>);
      seen.push(s.doc.textBetween(s.selection.from, s.selection.to));
    }
    expect(seen).toEqual(["A1", "A2", "A3", "A1"]);
    const back: (string | null)[] = [];
    for (let i = 0; i < 3; i += 1) {
      const tr = showNeighbourAgentBlock(s, "previous");
      s = s.apply(tr as NonNullable<typeof tr>);
      back.push(s.doc.textBetween(s.selection.from, s.selection.to));
    }
    expect(back).toEqual(["A3", "A2", "A1"]);
  });
});
