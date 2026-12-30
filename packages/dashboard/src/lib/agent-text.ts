import type { MarkType, Node as ProseNode, Schema } from "@tiptap/pm/model";
import {
  type EditorState,
  Plugin,
  PluginKey,
  TextSelection,
  type Transaction,
} from "@tiptap/pm/state";
import { Mapping } from "@tiptap/pm/transform";
import { Mark } from "@tiptap/react";

/**
 * Text that an agent wrote (D-126). It is a mark on the text, like bold, so no new block type is
 * needed and a post without agent text does not change. The editor draws a teal bar beside each
 * block that holds it. The web page, the email, the Markdown and the plain text ignore the mark
 * (packages/editor skips a mark it does not know), so a reader never sees it.
 */
export const AGENT_MARK = "agent";

/** Set on the transaction that puts agent text in the post, so the bar is kept. */
export const AGENT_INSERT_META = "agentText";
/** Set on the transaction that takes the bar off, so it does not start itself again. */
const AGENT_CLEARED_META = "agentCleared";

/** The words on hover and for the writer. Never colour alone. */
export const AGENT_LABEL = "Agent draft";

/**
 * The text blocks that a change touched and that hold agent text. The ranges come from the steps of
 * the change itself, so a block that only sits next to the change is never counted. A person edited
 * those words, so they are theirs now: the caller takes the mark off. Only the touched blocks lose
 * it, and the rest of the agent's text keeps its bar.
 */
export function editedAgentBlocks(
  transactions: readonly Transaction[],
  newDoc: ProseNode,
  type: MarkType,
): { from: number; to: number }[] {
  const all = new Mapping();
  for (const tr of transactions) for (const map of tr.mapping.maps) all.appendMap(map);
  const touched: [number, number][] = [];
  all.maps.forEach((map, index) => {
    const rest = all.slice(index + 1);
    map.forEach((_oldStart, _oldEnd, newStart, newEnd) => {
      touched.push([rest.map(newStart, -1), rest.map(newEnd, 1)]);
    });
  });
  const found = new Map<number, { from: number; to: number }>();
  for (const [from, to] of touched) {
    const end = Math.min(Math.max(to, from), newDoc.content.size);
    newDoc.nodesBetween(Math.min(from, end), end, (node, pos) => {
      if (!node.isTextblock) return true;
      const range = { from: pos + 1, to: pos + node.nodeSize - 1 };
      if (newDoc.rangeHasMark(range.from, range.to, type)) found.set(pos, range);
      return false;
    });
  }
  return [...found.values()];
}

function withoutBar(transactions: readonly Transaction[]): boolean {
  return transactions.some(
    (tr) => tr.getMeta(AGENT_INSERT_META) === true || tr.getMeta(AGENT_CLEARED_META) === true,
  );
}

/**
 * How many text blocks (paragraphs, headings, list items) hold agent text: the same blocks that
 * get a teal bar. The note over the editor shows only when it is above 0, and the publish warning
 * says the number (D-131).
 */
export function countAgentBlocks(schema: Schema, doc: ProseNode): number {
  return agentBlockRanges(schema, doc).length;
}

/** The text of each block that holds agent text, from the top of the post down (D-131, D-133). */
export function agentBlockRanges(schema: Schema, doc: ProseNode): { from: number; to: number }[] {
  const type = schema.marks[AGENT_MARK];
  if (!type) return [];
  const found: { from: number; to: number }[] = [];
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return true;
    const range = { from: pos + 1, to: pos + node.nodeSize - 1 };
    if (doc.rangeHasMark(range.from, range.to, type)) found.push(range);
    return false;
  });
  return found;
}

/**
 * Which part holds the cursor, counting the parts that hold agent text from the top: 1 for the
 * first. Gives 0 when the cursor is not in one of them (D-135). The note over the editor says
 * "Part 2 of 3" from this.
 */
export function agentBlockPosition(schema: Schema, doc: ProseNode, at: number): number {
  const index = agentBlockRanges(schema, doc).findIndex(
    (range) => at >= range.from && at <= range.to,
  );
  return index + 1;
}

/**
 * Selects the first block that holds agent text and scrolls to it, so the writer can read it
 * (D-133). Gives null when there is none. It only moves the selection: it changes no text.
 */
export function showFirstAgentBlock(state: EditorState): Transaction | null {
  const [first] = agentBlockRanges(state.schema, state.doc);
  if (!first) return null;
  return state.tr
    .setSelection(TextSelection.create(state.doc, first.from, first.to))
    .scrollIntoView();
}

/**
 * A transaction that takes the agent mark off all the text: the writer read it and accepts it as
 * their own (D-127). Null when there is none. It is a change to the post, so it saves like any
 * other edit.
 */
export function acceptAgentText(state: EditorState): Transaction | null {
  const type = state.schema.marks[AGENT_MARK];
  if (!type || !state.doc.rangeHasMark(0, state.doc.content.size, type)) return null;
  return state.tr.removeMark(0, state.doc.content.size, type).setMeta(AGENT_CLEARED_META, true);
}

/** The plugin that takes the bar off the blocks a person edits. */
export function agentTextPlugin(type: MarkType): Plugin {
  return new Plugin({
    key: new PluginKey("agentText"),
    appendTransaction(transactions, _oldState, newState) {
      if (!transactions.some((tr) => tr.docChanged) || withoutBar(transactions)) return null;
      const ranges = editedAgentBlocks(transactions, newState.doc, type);
      if (ranges.length === 0) return null;
      const tr = newState.tr;
      for (const range of ranges) tr.removeMark(range.from, range.to, type);
      return tr.setMeta(AGENT_CLEARED_META, true);
    },
  });
}

export const AgentText = Mark.create({
  name: AGENT_MARK,
  // Words typed at the end of agent text are the person's, so the mark does not grow.
  inclusive: false,

  parseHTML() {
    return [{ tag: "span[data-agent]" }];
  },

  renderHTML() {
    return ["span", { "data-agent": "true", title: AGENT_LABEL }, 0];
  },

  addProseMirrorPlugins() {
    return [agentTextPlugin(this.type)];
  },
});

/**
 * Moves the selection to the next or the previous block that holds agent text and scrolls to it
 * (D-134). "Next" is the first block that starts after the selection starts; "previous" is the last
 * block that ends before the selection starts. At the end of the list it goes round to the other
 * end. Gives null when there is none. It changes no text.
 */
export function showNeighbourAgentBlock(
  state: EditorState,
  direction: "next" | "previous",
): Transaction | null {
  const ranges = agentBlockRanges(state.schema, state.doc);
  const { from } = state.selection;
  const target =
    direction === "next"
      ? (ranges.find((range) => range.from > from) ?? ranges[0])
      : ([...ranges].reverse().find((range) => range.to < from) ?? ranges[ranges.length - 1]);
  if (!target) return null;
  return state.tr
    .setSelection(TextSelection.create(state.doc, target.from, target.to))
    .scrollIntoView();
}
