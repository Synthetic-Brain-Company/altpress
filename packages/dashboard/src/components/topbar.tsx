import { Bell, Plus, Search } from "lucide-react";

/** The page name on the left. Search, the bell and New post are not built yet, so they are off. */
export function Topbar({ title }: { title: string }) {
  return (
    <header className="flex h-[52px] shrink-0 items-center gap-3 border-b border-subtle px-8">
      <h2 className="flex-1 text-[13px] font-medium">{title}</h2>
      <button
        type="button"
        disabled
        title="Search comes soon"
        className="flex h-8 w-44 items-center gap-2 rounded-md border border-subtle bg-element px-2 text-[13px] text-placeholder"
      >
        <Search size={14} aria-hidden />
        <span className="flex-1 text-left">Search</span>
        <kbd className="rounded-sm font-sans border border-subtle px-1 text-xs font-medium">
          Ctrl K
        </kbd>
      </button>
      <button
        type="button"
        disabled
        title="Notifications come soon"
        className="flex size-8 items-center justify-center rounded-md text-muted"
      >
        <Bell size={16} aria-hidden />
        <span className="sr-only">Notifications</span>
      </button>
      <button
        type="button"
        disabled
        title="The editor comes soon"
        className="flex h-8 items-center gap-1.5 rounded-md bg-accent px-3 text-[13px] font-medium text-on-accent"
      >
        <Plus size={14} aria-hidden />
        New post
      </button>
    </header>
  );
}
