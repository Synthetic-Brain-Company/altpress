import { type KeyboardEvent, type ReactNode, useEffect, useRef } from "react";
import { cx } from "./cx";

type Item = { id: string; label: string; count?: number };

/** Moves to the next or previous item with the arrow keys, and focuses it. */
function arrowKeys(ids: string[], value: string, onChange: (id: string) => void, attr: string) {
  return (event: KeyboardEvent<HTMLElement>) => {
    const step =
      event.key === "ArrowRight" || event.key === "ArrowDown"
        ? 1
        : event.key === "ArrowLeft" || event.key === "ArrowUp"
          ? -1
          : 0;
    if (step === 0) return;
    event.preventDefault();
    const next = ids[(ids.indexOf(value) + step + ids.length) % ids.length];
    if (next === undefined) return;
    onChange(next);
    event.currentTarget.parentElement?.querySelector<HTMLElement>(`[${attr}="${next}"]`)?.focus();
  };
}

/** Underline tabs: different views of the same list or item, inside one page. */
export function Tabs({
  label,
  tabs,
  value,
  onChange,
  idPrefix,
  controls,
}: {
  label: string;
  tabs: Item[];
  value: string;
  onChange: (id: string) => void;
  /** Gives each tab the id `${idPrefix}-${tab.id}`, so the panel can name its tab. */
  idPrefix?: string;
  /** The id of the panel the tabs switch. */
  controls?: string;
}) {
  const onKeyDown = arrowKeys(
    tabs.map((tab) => tab.id),
    value,
    onChange,
    "data-tab",
  );
  return (
    <div role="tablist" aria-label={label} className="flex gap-5 border-b border-subtle">
      {tabs.map((tab) => {
        const open = tab.id === value;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            data-tab={tab.id}
            id={idPrefix ? `${idPrefix}-${tab.id}` : undefined}
            aria-controls={controls}
            aria-selected={open}
            tabIndex={open ? 0 : -1}
            onClick={() => onChange(tab.id)}
            onKeyDown={onKeyDown}
            className={cx(
              "-mb-px flex items-center gap-2 border-b-2 pb-2 text-body font-medium whitespace-nowrap",
              open ? "border-accent text-ink" : "border-transparent text-muted hover:text-ink",
            )}
          >
            {tab.label}
            {tab.count !== undefined ? (
              <span className="rounded-full bg-element px-2 text-caption text-muted">
                {tab.count}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

/** The left menu. It is used in one place only: Settings. */
export function SideNav({
  label,
  items,
  value,
  onChange,
}: {
  label: string;
  items: Array<Item & { icon?: ReactNode }>;
  value: string;
  onChange: (id: string) => void;
}) {
  const nav = useRef<HTMLElement>(null);
  // On a phone the menu scrolls sideways. Bring the open item into view, so it is never cut off.
  useEffect(() => {
    const box = nav.current;
    const open = box?.querySelector<HTMLElement>("[aria-current]");
    if (!box || !open || box.scrollWidth <= box.clientWidth) return;
    const shift = open.getBoundingClientRect().left - box.getBoundingClientRect().left;
    box.scrollLeft += shift - (box.clientWidth - open.offsetWidth) / 2;
  }, [value]);
  return (
    <nav
      ref={nav}
      aria-label={label}
      className="flex w-full shrink-0 gap-0.5 overflow-x-auto lg:w-(--settings-nav-width) lg:flex-col lg:overflow-visible"
    >
      {items.map((item) => {
        const open = item.id === value;
        return (
          <button
            key={item.id}
            type="button"
            aria-current={open ? "page" : undefined}
            onClick={() => onChange(item.id)}
            className={cx(
              "flex h-(--control-md) shrink-0 items-center gap-2 rounded-md px-3 text-left text-body whitespace-nowrap",
              open
                ? "bg-selected font-medium text-ink"
                : "text-muted hover:bg-hover hover:text-ink",
            )}
          >
            {item.icon}
            {item.label}
          </button>
        );
      })}
    </nav>
  );
}

/** Two to four short options that change how something is shown, not what is shown. */
export function Segmented({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: Item[];
  value: string;
  onChange: (id: string) => void;
}) {
  return (
    <fieldset
      aria-label={label}
      className="inline-flex rounded-md border border-subtle bg-element p-0.5"
    >
      {options.map((option) => {
        const on = option.id === value;
        return (
          <button
            key={option.id}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(option.id)}
            className={cx(
              "h-(--control-sm) rounded-sm px-3 text-body-sm font-medium",
              on ? "bg-raised text-ink shadow-1" : "text-muted hover:text-ink",
            )}
          >
            {option.label}
          </button>
        );
      })}
    </fieldset>
  );
}
