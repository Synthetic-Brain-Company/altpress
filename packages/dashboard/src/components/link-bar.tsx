import { Button, InlineError, Input } from "@altpress/ui";
import type { Editor } from "@tiptap/react";
import { useEffect, useRef, useState } from "react";
import { cleanLinkAddress } from "../lib/link-address";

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
      <div className="min-w-48 flex-1">
        <Input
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
        />
      </div>
      <Button type="submit" kind="primary" disabled={nothingSelected}>
        Apply link
      </Button>
      {onLink ? <Button onClick={remove}>Remove link</Button> : null}
      <Button onClick={close}>Cancel</Button>
      {nothingSelected ? (
        <p role="status" className="w-full text-caption text-muted">
          Select the words you want to link first.
        </p>
      ) : null}
      {problem ? (
        <div className="w-full">
          <InlineError>{problem}</InlineError>
        </div>
      ) : null}
    </form>
  );
}
