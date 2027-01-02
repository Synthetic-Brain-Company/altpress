import { Button, Segmented } from "@altpress/ui";
import type { Editor } from "@tiptap/react";
import { CALLOUT_TONES, type CalloutTone } from "../lib/callout-extension";

// The cursor must stay where it is while a button is pressed, so a press never takes the focus.
function Strip({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <fieldset
      aria-label={label}
      onMouseDown={(event) => event.preventDefault()}
      className="m-0 flex min-w-0 flex-wrap items-center gap-2 border-0 border-b border-subtle px-0 py-2"
    >
      <span className="text-caption font-medium text-muted">{label}</span>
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
        <Button key={label} size="sm" onClick={run}>
          {label}
        </Button>
      ))}
    </Strip>
  );
}

const TONE_LABELS: Record<CalloutTone, string> = { note: "Note", tip: "Tip", warning: "Warning" };

/** The tone of a callout, and a way to take the box off and keep the words. */
export function CalloutControls({ editor, tone }: { editor: Editor; tone: CalloutTone }) {
  return (
    <Strip label="Callout">
      <Segmented
        label="Tone"
        value={tone}
        options={CALLOUT_TONES.map((option) => ({ id: option, label: TONE_LABELS[option] }))}
        onChange={(id) => editor.chain().focus().updateAttributes("callout", { tone: id }).run()}
      />
      <Button size="sm" onClick={() => editor.chain().focus().lift("callout").run()}>
        Remove callout
      </Button>
    </Strip>
  );
}
