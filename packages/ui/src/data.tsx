import type { ReactNode } from "react";
import { cx } from "./cx";

export type Column<Row> = {
  key: string;
  header: string;
  align?: "left" | "right";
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
    <div className="relative overflow-x-auto rounded-lg border border-subtle bg-raised">
      <table aria-label={label} className="w-full border-collapse text-left text-body">
        <thead className="bg-sidebar text-caption text-muted">
          <tr>
            {columns.map((column) => (
              <th
                key={column.key}
                scope="col"
                className={cx(
                  "h-(--row-height-compact) px-3 first:pl-4 last:pr-4",
                  column.align === "right" ? "text-right" : "text-left",
                )}
              >
                {column.header}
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
                    "max-w-0 truncate px-3 first:pl-4 last:pr-4",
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
    </div>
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
