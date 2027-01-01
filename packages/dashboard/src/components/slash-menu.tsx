import type { Block } from "../lib/slash-menu";

/**
 * The list of blocks that opens under the cursor when a writer types "/" on an empty line. The
 * text keeps the focus, so the keys are handled by the editor. This only draws the list and takes
 * a mouse click.
 */
export function SlashMenu({
  blocks,
  selected,
  x,
  y,
  onChoose,
}: {
  blocks: Block[];
  selected: number;
  x: number;
  y: number;
  onChoose: (block: Block) => void;
}) {
  return (
    <div
      role="listbox"
      aria-label="Blocks"
      style={{ left: x, top: y + 6 }}
      className="fixed z-30 max-h-72 w-64 overflow-y-auto rounded-lg border border-subtle bg-raised p-1 shadow-lg"
    >
      {blocks.length === 0 ? (
        <p className="px-2 py-1.5 text-[13px] text-muted">No block has that name.</p>
      ) : (
        blocks.map((block, index) => (
          <div
            key={block.id}
            role="option"
            tabIndex={-1}
            aria-selected={index === selected}
            // The text must keep the focus, or the cursor is lost.
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => onChoose(block)}
            onKeyDown={() => {}}
            className={`flex cursor-pointer flex-col rounded-md px-2 py-1.5 ${
              index === selected ? "bg-selected" : "hover:bg-hover"
            }`}
          >
            <span className="text-[13px] font-medium text-ink">{block.label}</span>
            <span className="text-xs text-muted">{block.hint}</span>
          </div>
        ))
      )}
    </div>
  );
}
