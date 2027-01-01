import type { Editor } from "@tiptap/react";
import { useEffect, useRef, useState } from "react";
import { cleanLinkAddress } from "../lib/link-address";

const BUTTON =
  "flex h-8 shrink-0 items-center whitespace-nowrap rounded-md border border-control bg-raised px-3 text-[13px] font-medium text-ink hover:bg-hover disabled:opacity-50";

/**
 * The small box under the toolbar where a writer types the address of a link. It opens from the
 * Link button and from Ctrl K. The link goes on the selected words, or on the whole link when the
 * cursor is inside one.
 */
export function LinkBar({ editor, onClose }: { editor: Editor; onClose: () => void }) {
  const onLink = editor.isActive("link");
  const nothingSelected = editor.state.selection.empty && !onLink;
  const [value, setValue] = useState(() => String(editor.getAttributes("link").href ?? ""));
  const [problem, setProblem] = useState("");
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    input.current?.focus();
    input.current?.select();
  }, []);

  function close() {
    onClose();
    editor.commands.focus();
  }

  function apply() {
    const result = cleanLinkAddress(value);
    if (!result.ok) {
      setProblem(result.message);
      return;
    }
    editor.chain().focus().extendMarkRange("link").setLink({ href: result.url }).run();
    onClose();
  }

  function remove() {
    editor.chain().focus().extendMarkRange("link").unsetLink().run();
    onClose();
  }

  return (
    <form
      aria-label="Link"
      onSubmit={(event) => {
        event.preventDefault();
        apply();
      }}
      className="flex flex-wrap items-center gap-2 border-b border-subtle py-2"
    >
      <input
        ref={input}
        type="text"
        aria-label="Link address"
        placeholder="Paste or type an address"
        value={value}
        disabled={nothingSelected}
        onChange={(event) => {
          setValue(event.target.value);
          setProblem("");
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            close();
          }
        }}
        className="h-8 min-w-48 flex-1 rounded-md border border-control bg-raised px-2 text-base text-ink placeholder:text-placeholder md:text-[13px]"
      />
      <button type="submit" className={BUTTON} disabled={nothingSelected}>
        Apply link
      </button>
      {onLink ? (
        <button type="button" className={BUTTON} onClick={remove}>
          Remove link
        </button>
      ) : null}
      <button type="button" className={BUTTON} onClick={close}>
        Cancel
      </button>
      {nothingSelected ? (
        <p role="status" className="w-full text-xs text-muted">
          Select the words you want to link first.
        </p>
      ) : null}
      {problem ? (
        <p role="alert" className="w-full text-xs text-danger-ink">
          {problem}
        </p>
      ) : null}
    </form>
  );
}
