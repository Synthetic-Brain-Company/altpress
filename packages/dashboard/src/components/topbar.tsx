import { Button, IconButton, Kbd } from "@altpress/ui";
import { Link } from "@tanstack/react-router";
import { Bell, Plus, Search } from "lucide-react";

/** What the New post button needs: start a draft, and say when it is busy or failed. */
export interface NewPostAction {
  mutate: () => void;
  isPending: boolean;
  isError: boolean;
}

/** The screens that have steps below them. Each earlier step in a title links to one of these. */
export type ParentPath = "/posts" | "/newsletter" | "/subscribers" | "/agents" | "/settings";

/**
 * The page name on the left. A title such as "Settings › Publication" shows as steps: each earlier
 * step is a link to its screen, and the last one is plain text. Search and the bell are not built
 * yet, so they are off. New post is left out on the editor page (that page has its own main button).
 */
export function Topbar({
  title,
  parent,
  newPost,
}: {
  title: string;
  parent?: ParentPath;
  newPost?: NewPostAction;
}) {
  const steps = title.split(" › ");
  return (
    <header className="flex h-(--topbar-height) shrink-0 items-center gap-3 border-b border-subtle px-4 lg:px-8">
      <nav aria-label="Breadcrumb" className="min-w-0 flex-1">
        <ol className="flex items-center gap-2 overflow-hidden text-body-sm whitespace-nowrap">
          {steps.map((step, index) => {
            const last = index === steps.length - 1;
            return (
              <li key={step} className="flex min-w-0 items-center gap-2">
                {index > 0 ? (
                  <span aria-hidden className="text-muted">
                    ›
                  </span>
                ) : null}
                {last || !parent ? (
                  <span
                    aria-current={last ? "page" : undefined}
                    className={`overflow-hidden text-ellipsis ${last ? "font-medium" : "text-muted"}`}
                  >
                    {step}
                  </span>
                ) : (
                  <Link to={parent} className="text-muted hover:text-ink hover:underline">
                    {step}
                  </Link>
                )}
              </li>
            );
          })}
        </ol>
      </nav>
      <button
        type="button"
        disabled
        title="Search comes soon"
        className="hidden h-(--control-sm) w-44 items-center gap-2 rounded-md border border-subtle bg-element px-2 text-body-sm text-placeholder lg:flex"
      >
        <Search size={16} aria-hidden />
        <span className="flex-1 text-left">Search</span>
        <Kbd>Ctrl K</Kbd>
      </button>
      <span className="hidden lg:block">
        <IconButton label="Notifications come soon" icon={Bell} disabled />
      </span>
      {newPost ? (
        <>
          {newPost.isError ? (
            <span role="alert" className="text-caption text-danger-ink">
              Could not start a post. Try again.
            </span>
          ) : null}
          <Button
            kind="primary"
            size="sm"
            icon={Plus}
            disabled={newPost.isPending}
            onClick={() => newPost.mutate()}
          >
            New post
          </Button>
        </>
      ) : null}
    </header>
  );
}
