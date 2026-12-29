import type { Node as ProseNode } from "@tiptap/pm/model";
import { EditorState } from "@tiptap/pm/state";
import { getSchema } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { describe, expect, it } from "vitest";
import { AgentText, acceptAgentText, agentTextPlugin, countAgentBlocks } from "./agent-text";

const schema = getSchema([StarterKit, AgentText]);
const AGENT = { type: "agent" };

function start(content: unknown[]): EditorState {
  const doc: ProseNode = schema.nodeFromJSON({ type: "doc", content });
  return EditorState.create({ doc, plugins: [agentTextPlugin(schema.marks.agent as never)] });
}

const agentPara = (text: string) => ({
  type: "paragraph",
  content: [{ type: "text", text, marks: [AGENT] }],
});

describe("acceptAgentText", () => {
  it("takes the mark off all the text, in every block, and keeps the words", () => {
    const state = start([
      agentPara("One"),
      { type: "paragraph", content: [{ type: "text", text: "Mine" }] },
      { type: "bulletList", content: [{ type: "listItem", content: [agentPara("Item")] }] },
    ]);
    const tr = acceptAgentText(state);
    expect(tr).not.toBeNull();
    const next = state.apply(tr as NonNullable<typeof tr>);
    expect(countAgentBlocks(schema, next.doc)).toBe(0);
    expect(next.doc.textContent).toBe("OneMineItem");
  });

  it("keeps the other marks, so a link stays a link", () => {
    const state = start([
      {
        type: "paragraph",
        content: [
          {
            type: "text",
            text: "A link",
            marks: [{ type: "link", attrs: { href: "https://example.com/a" } }, AGENT],
          },
        ],
      },
    ]);
    const tr = acceptAgentText(state);
    const next = state.apply(tr as NonNullable<typeof tr>);
    const marks = next.doc.firstChild?.firstChild?.marks.map((mark) => mark.type.name);
    expect(marks).toEqual(["link"]);
  });

  it("gives nothing when there is no agent text", () => {
    const state = start([{ type: "paragraph", content: [{ type: "text", text: "Mine" }] }]);
    expect(acceptAgentText(state)).toBeNull();
  });

  it("changes the text, so the post is saved", () => {
    const state = start([agentPara("One")]);
    const tr = acceptAgentText(state);
    expect(tr?.docChanged).toBe(true);
  });
});
