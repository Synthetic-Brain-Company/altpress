import { Bell, Plus, Search } from "lucide-react";

/** What the New post button needs: start a draft, and say when it is busy or failed. */
export interface NewPostAction {
  mutate: () => void;
  isPending: boolean;
  isError: boolean;
}

/**
 * The page name on the left. Search and the bell are not built yet, so they are off. New post is
 * left out on the editor page (that page has its own main button).
 */
export function Topbar({ title, newPost }: { title: string; newPost?: NewPostAction }) {
  return (
    <header className="flex h-[52px] shrink-0 items-center gap-3 border-b border-subtle px-4 lg:px-8">
      <h2 className="min-w-0 flex-1 overflow-hidden text-[13px] font-medium text-ellipsis whitespace-nowrap">
        {title}
      </h2>
      <button
        type="button"
        disabled
        title="Search comes soon"
        className="hidden h-8 w-44 items-center gap-2 rounded-md border border-subtle bg-element px-2 text-[13px] text-placeholder lg:flex"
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
        className="hidden size-8 items-center justify-center rounded-md text-muted lg:flex"
      >
        <Bell size={16} aria-hidden />
        <span className="sr-only">Notifications</span>
      </button>
      {newPost ? (
        <>
          {newPost.isError ? (
            <span role="alert" className="text-xs text-danger-ink">
              Could not start a post. Try again.
            </span>
          ) : null}
          <button
            type="button"
            disabled={newPost.isPending}
            onClick={() => newPost.mutate()}
            className="flex h-8 items-center gap-1.5 rounded-md bg-accent px-3 text-[13px] font-medium text-on-accent hover:bg-accent-hover disabled:opacity-50"
          >
            <Plus size={14} aria-hidden />
            New post
          </button>
        </>
      ) : null}
    </header>
  );
}
