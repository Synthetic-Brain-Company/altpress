import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
  Bot,
  CalendarClock,
  Check,
  ExternalLink,
  EyeOff,
  FilePlus,
  FlaskConical,
  Pencil,
  Search,
  Send,
  Trash2,
} from "lucide-react";
import { useEffect, useState } from "react";
import { RowMenu, RowMenuItem, RowMenuSeparator } from "../components/row-menu";
import { categoriesApi } from "../lib/categories";
import {
  dateLabel,
  deleteWarning,
  deliveryLabel,
  PAGE_SIZE,
  type PostItem,
  type PostTab,
  postsApi,
  rangeLabel,
  rowAction,
  statusView,
  TABS,
  viewAddress,
} from "../lib/posts";
import { ApiProblem } from "../lib/settings-api";
import { tagsApi, tagsSummary } from "../lib/tags";
import { TRASH_NOTE } from "../lib/trash";

type RowKind = "publish" | "unpublish" | "delete";

import { useNewPage } from "../lib/use-new-post";
import { EmptyPosts } from "./empty-posts";
import { SampleBanner } from "./sample-banner";
import { Trash } from "./trash";

const PAGE_BUTTON =
  "flex h-8 items-center rounded-md border border-control bg-raised px-3 text-[13px] font-medium text-ink hover:bg-hover disabled:opacity-50";
const HEADING = "text-2xl leading-8 font-semibold tracking-[-0.01em]";

const TONES = {
  draft: { icon: Pencil, style: "border-subtle bg-element text-ink" },
  agent: { icon: Bot, style: "border-transparent bg-agent-solid text-on-agent" },
  scheduled: { icon: CalendarClock, style: "border-subtle bg-selected text-accent-ink" },
  published: { icon: Check, style: "border-success-border bg-success-tint text-success-ink" },
} as const;

/** Every status has an icon and a word, never colour alone. */
export function StatusChip({ post }: { post: PostItem }) {
  const view = statusView(post);
  const { icon: Icon, style } = TONES[view.tone];
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs ${style}`}
    >
      <Icon size={11} aria-hidden />
      {view.label}
    </span>
  );
}

function problemText(error: unknown): string {
  return error instanceof ApiProblem
    ? error.message
    : "Something went wrong. Reload the page and try again.";
}

/** The Posts page: tabs for each status, a search box, and the table a page at a time. */
export function Posts() {
  const newPage = useNewPage();
  const [tab, setTab] = useState<PostTab>("all");
  const [tag, setTag] = useState("");
  const [category, setCategory] = useState("");
  const [typed, setTyped] = useState("");
  const [search, setSearch] = useState("");
  // Cursors of the pages already seen. The last one is the page on screen.
  const [cursors, setCursors] = useState<(string | null)[]>([null]);
  const [inTrash, setInTrash] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setSearch(typed), 250);
    return () => clearTimeout(timer);
  }, [typed]);

  const queryClient = useQueryClient();
  // The row that waits for "yes, do it". Going live is the writer's own decision.
  const [confirming, setConfirming] = useState<{ id: string; kind: RowKind } | null>(null);
  const change = useMutation({
    mutationFn: ({ id, kind }: { id: string; kind: RowKind }) =>
      kind === "publish"
        ? postsApi.publish(id)
        : kind === "unpublish"
          ? postsApi.unpublish(id)
          : postsApi.remove(id),
    onSettled: () => {
      setConfirming(null);
      return queryClient.invalidateQueries({ queryKey: ["posts"] });
    },
  });

  const cursor = cursors[cursors.length - 1] ?? null;
  const posts = useQuery({
    queryKey: ["posts", tab, search, tag, category, cursor],
    queryFn: () => postsApi.list({ tab, search, cursor, tag, category }),
    placeholderData: keepPreviousData,
  });

  function choose(next: PostTab) {
    setTab(next);
    setCursors([null]);
  }

  // The tag filter lists every tag. If the list cannot load, the box just is not there.
  const allTags = useQuery({ queryKey: ["tags"], queryFn: () => tagsApi.list() });

  function pickTag(slug: string) {
    setTag(slug);
    setCursors([null]);
  }

  // Same for the category filter.
  const allCategories = useQuery({ queryKey: ["categories"], queryFn: () => categoriesApi.list() });

  function pickCategory(slug: string) {
    setCategory(slug);
    setCursors([null]);
  }

  function find(value: string) {
    setTyped(value);
    setCursors([null]);
  }

  if (inTrash) return <Trash onBack={() => setInTrash(false)} />;

  if (posts.isError && !posts.data) {
    return (
      <div className="px-8 py-6">
        <h1 className={HEADING}>Posts</h1>
        <p role="alert" className="mt-6 text-[13px] text-danger-ink">
          {problemText(posts.error)}{" "}
          <button type="button" onClick={() => posts.refetch()} className="underline">
            Try again
          </button>
        </p>
      </div>
    );
  }
  if (posts.isPending) {
    return (
      <div className="px-8 py-6">
        <h1 className={HEADING}>Posts</h1>
        <p className="mt-6 text-[13px] text-muted">Loading posts…</p>
      </div>
    );
  }

  const { data: items, counts, nextCursor } = posts.data;
  // A new writer sees the friendly start, not an empty table.
  // The trash link stays, so a writer whose only post was deleted can still restore it.
  if (counts.all === 0) {
    return (
      <>
        <EmptyPosts />
        <p className="pb-8 text-center text-[13px] text-muted">
          Deleted a post by mistake?{" "}
          <button
            type="button"
            onClick={() => setInTrash(true)}
            className="text-accent-ink underline"
          >
            Open the trash
          </button>
        </p>
      </>
    );
  }

  const start = (cursors.length - 1) * PAGE_SIZE;
  const filtered = search.trim() !== "" || tag !== "" || category !== "";

  return (
    <div className="px-8 py-6">
      <div className="flex items-center justify-between">
        <h1 className={HEADING}>Posts</h1>
        <div className="flex items-center gap-2">
          {newPage.isError ? (
            <span role="alert" className="text-xs text-danger-ink">
              Could not start a page. Try again.
            </span>
          ) : null}
          <button
            type="button"
            disabled={newPage.isPending}
            onClick={() => newPage.mutate()}
            className={`${PAGE_BUTTON} gap-1.5`}
          >
            <FilePlus size={14} aria-hidden />
            New page
          </button>
          <button
            type="button"
            onClick={() => setInTrash(true)}
            className={`${PAGE_BUTTON} gap-1.5`}
          >
            <Trash2 size={14} aria-hidden />
            Trash
          </button>
        </div>
      </div>

      <SampleBanner />

      <nav
        aria-label="Filter by status"
        className="mt-4 flex gap-4 border-b border-subtle text-[13px]"
      >
        {TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => choose(item.id)}
            aria-current={tab === item.id ? "page" : undefined}
            className={`-mb-px flex items-center gap-1.5 border-b-2 pb-2 ${
              tab === item.id
                ? "border-accent font-medium text-ink"
                : "border-transparent text-muted hover:text-ink"
            }`}
          >
            {item.label}
            <span className="rounded bg-element px-1.5 text-xs text-ink">{counts[item.id]}</span>
          </button>
        ))}
      </nav>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <div className="relative w-full max-w-xs">
          <Search size={14} aria-hidden className="absolute top-2.5 left-2.5 text-muted" />
          <input
            type="search"
            aria-label="Search titles"
            placeholder="Search titles"
            value={typed}
            onChange={(event) => find(event.target.value)}
            className="h-9 w-full rounded-md border border-control bg-raised pr-2 pl-8 text-base text-ink placeholder:text-placeholder md:text-[13px]"
          />
        </div>
        {allTags.data && allTags.data.data.length > 0 ? (
          <select
            aria-label="Filter by tag"
            value={tag}
            onChange={(event) => pickTag(event.target.value)}
            className="h-9 rounded-md border border-control bg-raised px-2 text-base text-ink md:text-[13px]"
          >
            <option value="">All tags</option>
            {allTags.data.data.map((item) => (
              <option key={item.id} value={item.slug}>
                {item.name}
              </option>
            ))}
          </select>
        ) : null}
        {allCategories.data && allCategories.data.data.length > 0 ? (
          <select
            aria-label="Filter by category"
            value={category}
            onChange={(event) => pickCategory(event.target.value)}
            className="h-9 rounded-md border border-control bg-raised px-2 text-base text-ink md:text-[13px]"
          >
            <option value="">All categories</option>
            {allCategories.data.data.map((item) => (
              <option key={item.id} value={item.slug}>
                {item.name}
              </option>
            ))}
          </select>
        ) : null}
      </div>

      {change.isError ? (
        <p role="alert" className="mt-3 text-xs text-danger-ink">
          {problemText(change.error)}
        </p>
      ) : null}

      {posts.isError ? (
        <p role="alert" className="mt-3 text-xs text-danger-ink">
          {problemText(posts.error)}
        </p>
      ) : null}

      {items.length === 0 ? (
        <p className="mt-10 text-center text-[13px] text-muted">
          {filtered ? "No posts match your search." : "No posts in this tab yet."}
          {filtered ? (
            <>
              {" "}
              <button
                type="button"
                onClick={() => {
                  find("");
                  pickTag("");
                  pickCategory("");
                }}
                className="text-accent-ink underline"
              >
                Clear the search
              </button>
            </>
          ) : null}
        </p>
      ) : (
        <div className="relative mt-3 overflow-x-auto">
          <table className="w-full min-w-[44rem] table-fixed text-left text-[13px]">
            <thead>
              <tr className="border-b border-subtle text-xs text-muted">
                <th scope="col" className="py-2 pr-3 font-medium">
                  Title
                </th>
                <th scope="col" className="w-32 py-2 pr-3 font-medium">
                  Status
                </th>
                <th scope="col" className="w-32 py-2 pr-3 font-medium">
                  Tags
                </th>
                <th scope="col" className="w-44 py-2 pr-3 font-medium">
                  Date
                </th>
                <th scope="col" className="w-32 py-2 pr-3 font-medium">
                  Goes to
                </th>
                <th scope="col" className="w-12 py-2 text-right font-medium">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {items.map((post) => (
                <tr key={post.id} className="border-b border-subtle hover:bg-hover">
                  <td className="overflow-hidden py-2.5 pr-3 font-medium text-ellipsis whitespace-nowrap">
                    <Link
                      to="/posts/$id"
                      params={{ id: post.id }}
                      className="hover:text-accent-ink hover:underline"
                    >
                      {post.title}
                    </Link>
                    {post.kind === "page" ? (
                      <span className="ml-2 text-xs font-normal text-muted">Page</span>
                    ) : null}
                    {post.isSample ? (
                      <span className="ml-2 inline-flex items-center gap-1 rounded-full border border-subtle px-2 py-0.5 text-xs font-normal text-muted">
                        <FlaskConical size={11} aria-hidden />
                        Sample
                      </span>
                    ) : null}
                  </td>
                  <td className="py-2.5 pr-3">
                    <StatusChip post={post} />
                  </td>
                  <td className="overflow-hidden py-2.5 pr-3 text-ellipsis whitespace-nowrap text-muted">
                    {(() => {
                      const { first, more } = tagsSummary(post.tags);
                      return first === null ? null : (
                        <span title={post.tags.map((item) => item.name).join(", ")}>
                          <span className="rounded border border-subtle bg-element px-1.5 py-0.5 text-xs text-ink">
                            {first}
                          </span>
                          {more > 0 ? <span className="ml-1.5 text-xs">+{more}</span> : null}
                        </span>
                      );
                    })()}
                  </td>
                  <td className="py-2.5 pr-3 whitespace-nowrap text-muted">{dateLabel(post)}</td>
                  <td className="py-2.5 pr-3 whitespace-nowrap text-muted">
                    {deliveryLabel(post.delivery)}
                  </td>
                  <td className="py-2.5 text-right">
                    {(() => {
                      const action = rowAction(post);
                      if (confirming?.id === post.id) {
                        const label =
                          confirming.kind === "delete" ? "Delete now" : (action?.confirm ?? "");
                        return (
                          <span className="inline-flex flex-col items-end gap-1">
                            {confirming.kind === "delete" ? (
                              <span className="text-xs text-muted">
                                {deleteWarning(post)} {TRASH_NOTE}
                              </span>
                            ) : null}
                            <span className="inline-flex gap-2">
                              <button
                                type="button"
                                className={PAGE_BUTTON}
                                disabled={change.isPending}
                                onClick={() =>
                                  change.mutate({ id: post.id, kind: confirming.kind })
                                }
                              >
                                {label}
                              </button>
                              <button
                                type="button"
                                className={PAGE_BUTTON}
                                disabled={change.isPending}
                                onClick={() => setConfirming(null)}
                              >
                                Cancel
                              </button>
                            </span>
                          </span>
                        );
                      }
                      return (
                        <RowMenu label={`Actions for ${post.title}`}>
                          <RowMenuItem asChild>
                            <Link to="/posts/$id" params={{ id: post.id }}>
                              <Pencil size={14} aria-hidden />
                              Edit
                            </Link>
                          </RowMenuItem>
                          {viewAddress(post) ? (
                            <RowMenuItem asChild>
                              <a href={viewAddress(post) ?? "/"} target="_blank" rel="noreferrer">
                                <ExternalLink size={14} aria-hidden />
                                View on the site
                              </a>
                            </RowMenuItem>
                          ) : null}
                          {action ? (
                            <RowMenuItem
                              onSelect={() => setConfirming({ id: post.id, kind: action.id })}
                            >
                              {action.id === "publish" ? (
                                <Send size={14} aria-hidden />
                              ) : (
                                <EyeOff size={14} aria-hidden />
                              )}
                              {action.label}
                            </RowMenuItem>
                          ) : null}
                          <RowMenuSeparator />
                          <RowMenuItem
                            danger
                            onSelect={() => setConfirming({ id: post.id, kind: "delete" })}
                          >
                            <Trash2 size={14} aria-hidden />
                            Delete
                          </RowMenuItem>
                        </RowMenu>
                      );
                    })()}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="mt-3 flex items-center justify-between text-xs text-muted">
        <p>{rangeLabel(start, items.length, filtered ? null : counts[tab])}</p>
        <div className="flex gap-2">
          <button
            type="button"
            className={PAGE_BUTTON}
            disabled={cursors.length === 1}
            onClick={() => setCursors((list) => list.slice(0, -1))}
          >
            Previous
          </button>
          <button
            type="button"
            className={PAGE_BUTTON}
            disabled={!nextCursor}
            onClick={() => nextCursor && setCursors((list) => [...list, nextCursor])}
          >
            Next
          </button>
        </div>
      </div>
    </div>
  );
}
