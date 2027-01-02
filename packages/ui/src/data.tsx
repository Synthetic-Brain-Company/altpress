import type { ReactNode } from "react";
import { Button } from "./button";
import { cx } from "./cx";

export type Column<Row> = {
  key: string;
  header: string;
  align?: "left" | "right";
  /** A width class for the column, such as `w-32`. Columns without one share what is left. */
  width?: string;
  /** Shows the header to screen readers only, for a column of buttons. */
  headerHidden?: boolean;
  /** Lets the cell use more than one line. Without it, long text is cut with an ellipsis. */
  wrap?: boolean;
  cell: (row: Row) => ReactNode;
};

/**
 * Every list of items. An outlined box with a shaded header row. The box scrolls sideways inside
 * itself on a phone, never the page, and it is `relative` so anything lifted out stays inside it.
 */
export function DataTable<Row>({
  label,
  columns,
  rows,
  rowKey,
}: {
  label: string;
  columns: Column<Row>[];
  rows: Row[];
  rowKey: (row: Row) => string;
}) {
  return (
    <section
      aria-label={`${label}, scrolls sideways`}
      // A box that scrolls must be reachable with the keyboard, even when no row holds a link.
      // biome-ignore lint/a11y/noNoninteractiveTabindex: the scroll box is a labelled region
      tabIndex={0}
      className="relative overflow-x-auto rounded-lg border border-subtle bg-raised"
    >
      <table
        aria-label={label}
        className="w-full min-w-[44rem] table-fixed border-collapse text-left text-body"
      >
        <thead className="bg-sidebar text-caption text-muted">
          <tr>
            {columns.map((column) => (
              <th
                key={column.key}
                scope="col"
                className={cx(
                  "h-(--row-height-compact) px-3 font-medium first:pl-4 last:pr-4",
                  column.align === "right" ? "text-right" : "text-left",
                  column.width,
                )}
              >
                {column.headerHidden ? (
                  <span className="sr-only">{column.header}</span>
                ) : (
                  column.header
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr
              key={rowKey(row)}
              className="h-(--row-height) border-t border-subtle hover:bg-hover"
            >
              {columns.map((column) => (
                <td
                  key={column.key}
                  className={cx(
                    "px-3 first:pl-4 last:pr-4",
                    !column.wrap && "truncate",
                    column.align === "right" ? "text-right tabular-nums" : "text-left",
                  )}
                >
                  {column.cell(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

/** A short list: 40 px rows with an icon, a title, a muted note and an action. */
export function List({
  items,
}: {
  items: Array<{ id: string; title: string; icon?: ReactNode; meta?: string; action?: ReactNode }>;
}) {
  return (
    <ul className="divide-y divide-subtle">
      {items.map((item) => (
        <li key={item.id} className="flex h-(--list-row-height) items-center gap-3">
          {item.icon}
          <span className="min-w-0 flex-1 truncate text-body">{item.title}</span>
          {item.meta ? <span className="text-body-sm text-muted">{item.meta}</span> : null}
          {item.action}
        </li>
      ))}
    </ul>
  );
}

/** Key and value pairs. The keys are muted, on the left. */
export function DescriptionList({ items }: { items: Array<{ term: string; detail: ReactNode }> }) {
  return (
    <dl className="grid grid-cols-[minmax(0,1fr)_minmax(0,2fr)] gap-x-4 gap-y-2 text-body">
      {items.map((item) => (
        <div key={item.term} className="contents">
          <dt className="text-muted">{item.term}</dt>
          <dd>{item.detail}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Under a table: where you are in the list, and the two buttons that move. */
export function Pager({
  summary,
  canPrevious,
  canNext,
  onPrevious,
  onNext,
}: {
  summary: string;
  canPrevious: boolean;
  canNext: boolean;
  onPrevious?: () => void;
  onNext?: () => void;
}) {
  return (
    <div className="mt-3 flex items-center justify-between text-caption text-muted">
      <p>{summary}</p>
      <div className="flex gap-2">
        <Button size="sm" disabled={!canPrevious} onClick={onPrevious}>
          Previous
        </Button>
        <Button size="sm" disabled={!canNext} onClick={onNext}>
          Next
        </Button>
      </div>
    </div>
  );
}
