import { getSchema } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { describe, expect, it } from "vitest";
import { AgentText, countAgentBlocks } from "./agent-text";

const schema = getSchema([StarterKit, AgentText]);
const AGENT = { type: "agent" };
const text = (value: string, agent: boolean) => ({
  type: "text",
  text: value,
  ...(agent ? { marks: [AGENT] } : {}),
});
const para = (...parts: ReturnType<typeof text>[]) => ({ type: "paragraph", content: parts });
const count = (...content: unknown[]) =>
  countAgentBlocks(schema, schema.nodeFromJSON({ type: "doc", content }));

describe("countAgentBlocks", () => {
  it("is 0 for a post of a person's words, and for an empty post", () => {
    expect(count(para(text("Mine", false)))).toBe(0);
    expect(count({ type: "paragraph" })).toBe(0);
  });

  it("counts each text block that has agent text, not each piece of text", () => {
    expect(count(para(text("One", true)), para(text("Mine", false)), para(text("Two", true)))).toBe(
      2,
    );
    // Two agent pieces in one paragraph are one block.
    expect(count(para(text("a", true), text(" b", false), text(" c", true)))).toBe(1);
  });

  it("counts a block that is partly agent text, and headings", () => {
    expect(count(para(text("Mine and ", false), text("theirs", true)))).toBe(1);
    expect(
      count(
        { type: "heading", attrs: { level: 2 }, content: [text("Sources", true)] },
        para(text("Fact", true)),
      ),
    ).toBe(2);
  });

  it("counts each item of a list", () => {
    const item = (value: string) => ({ type: "listItem", content: [para(text(value, true))] });
    expect(count({ type: "bulletList", content: [item("A"), item("B"), item("C")] })).toBe(3);
  });

  it("counts a block inside a quote", () => {
    expect(
      count({ type: "blockquote", content: [para(text("Said", true)), para(text("Mine", false))] }),
    ).toBe(1);
  });

  it("is 0 when the editor does not know the agent mark at all", () => {
    const bare = getSchema([StarterKit]);
    const doc = bare.nodeFromJSON({
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "Words" }] }],
    });
    expect(countAgentBlocks(bare, doc)).toBe(0);
  });
});
