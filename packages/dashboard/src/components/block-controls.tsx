import type { Editor } from "@tiptap/react";
import { CALLOUT_TONES, type CalloutTone } from "../lib/callout-extension";

const BUTTON =
  "flex h-8 shrink-0 items-center whitespace-nowrap rounded-md border border-control bg-raised px-3 text-[13px] font-medium text-ink hover:bg-hover";
const PRESSED = "border-accent bg-selected text-accent-ink";

function Strip({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <fieldset
      aria-label={label}
      className="m-0 flex min-w-0 flex-wrap items-center gap-2 border-0 border-b border-subtle px-0 py-2"
    >
      <span className="text-xs font-medium text-muted">{label}</span>
      {children}
    </fieldset>
  );
}

/** What a writer can do to a table while the cursor is in it. */
export function TableControls({ editor }: { editor: Editor }) {
  const actions: { label: string; run: () => void }[] = [
    { label: "Add row below", run: () => editor.chain().focus().addRowAfter().run() },
    { label: "Add column right", run: () => editor.chain().focus().addColumnAfter().run() },
    { label: "Delete row", run: () => editor.chain().focus().deleteRow().run() },
    { label: "Delete column", run: () => editor.chain().focus().deleteColumn().run() },
    { label: "Header row", run: () => editor.chain().focus().toggleHeaderRow().run() },
    { label: "Delete table", run: () => editor.chain().focus().deleteTable().run() },
  ];
  return (
    <Strip label="Table">
      {actions.map(({ label, run }) => (
        <button
          key={label}
          type="button"
          className={BUTTON}
          // The cursor must stay in the cell.
          onMouseDown={(event) => event.preventDefault()}
          onClick={run}
        >
          {label}
        </button>
      ))}
    </Strip>
  );
}

const TONE_LABELS: Record<CalloutTone, string> = { note: "Note", tip: "Tip", warning: "Warning" };

/** The tone of a callout, and a way to take the box off and keep the words. */
export function CalloutControls({ editor, tone }: { editor: Editor; tone: CalloutTone }) {
  return (
    <Strip label="Callout">
      {CALLOUT_TONES.map((option) => (
        <button
          key={option}
          type="button"
          aria-pressed={option === tone}
          className={`${BUTTON} ${option === tone ? PRESSED : ""}`}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => editor.chain().focus().updateAttributes("callout", { tone: option }).run()}
        >
          {TONE_LABELS[option]}
        </button>
      ))}
      <button
        type="button"
        className={BUTTON}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => editor.chain().focus().lift("callout").run()}
      >
        Remove callout
      </button>
    </Strip>
  );
}
