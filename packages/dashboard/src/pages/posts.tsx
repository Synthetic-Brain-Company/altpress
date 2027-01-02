import {
  Alert,
  Button,
  type Column,
  DataTable,
  InlineError,
  Page,
  PageHeader,
  Pager,
  Pill,
  RowMenu,
  RowMenuItem,
  RowMenuSeparator,
  SearchInput,
  Select,
  Skeleton,
  StatusPill,
  Tabs,
  Tag,
} from "@altpress/ui";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ExternalLink, EyeOff, FilePlus, FlaskConical, Pencil, Send, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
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

const STATUS_OF = {
  draft: "draft",
  agent: "agent-draft",
  scheduled: "scheduled",
  published: "published",
} as const;

/** Every status has an icon and a word, never colour alone. */
export function StatusChip({ post }: { post: PostItem }) {
  const view = statusView(post);
  return <StatusPill status={STATUS_OF[view.tone]}>{view.label}</StatusPill>;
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
      <Page>
        <PageHeader title="Posts" />
        <Alert
          kind="danger"
          actions={
            <Button size="sm" onClick={() => posts.refetch()}>
              Try again
            </Button>
          }
        >
          {problemText(posts.error)}
        </Alert>
      </Page>
    );
  }
  if (posts.isPending) {
    return (
      <Page>
        <PageHeader title="Posts" />
        <Skeleton rows={5} />
      </Page>
    );
  }

  const { data: items, counts, nextCursor } = posts.data;
  // A new writer sees the friendly start, not an empty table.
  // The trash link stays, so a writer whose only post was deleted can still restore it.
  if (counts.all === 0) {
    return (
      <>
        <EmptyPosts />
        <p className="pb-8 text-center text-body-sm text-muted">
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

  const columns: Column<PostItem>[] = [
    {
      key: "title",
      header: "Title",
      cell: (post) => (
        <>
          <Link
            to="/posts/$id"
            params={{ id: post.id }}
            className="font-medium hover:text-accent-ink hover:underline"
          >
            {post.title}
          </Link>
          {post.kind === "page" ? <span className="ml-2 text-caption text-muted">Page</span> : null}
          {post.isSample ? (
            <span className="ml-2">
              <Pill tone="neutral" icon={FlaskConical}>
                Sample
              </Pill>
            </span>
          ) : null}
        </>
      ),
    },
    {
      key: "status",
      header: "Status",
      width: "w-32",
      cell: (post) => <StatusChip post={post} />,
    },
    {
      key: "tags",
      header: "Tags",
      width: "w-32",
      cell: (post) => {
        const { first, more } = tagsSummary(post.tags);
        return first === null ? null : (
          <span title={post.tags.map((item) => item.name).join(", ")}>
            <Tag>{first}</Tag>
            {more > 0 ? <span className="ml-1.5 text-caption text-muted">+{more}</span> : null}
          </span>
        );
      },
    },
    {
      key: "date",
      header: "Date",
      width: "w-44",
      cell: (post) => <span className="text-muted">{dateLabel(post)}</span>,
    },
    {
      key: "goes-to",
      header: "Goes to",
      width: "w-32",
      cell: (post) => <span className="text-muted">{deliveryLabel(post.delivery)}</span>,
    },
    {
      key: "actions",
      header: "Actions",
      headerHidden: true,
      align: "right",
      width: "w-12",
      wrap: true,
      cell: (post) => {
        const action = rowAction(post);
        if (confirming?.id === post.id) {
          const label = confirming.kind === "delete" ? "Delete now" : (action?.confirm ?? "");
          return (
            <span className="inline-flex flex-col items-end gap-1">
              {confirming.kind === "delete" ? (
                <span className="text-caption text-muted">
                  {deleteWarning(post)} {TRASH_NOTE}
                </span>
              ) : null}
              <span className="inline-flex gap-2">
                <Button
                  size="sm"
                  disabled={change.isPending}
                  onClick={() => change.mutate({ id: post.id, kind: confirming.kind })}
                >
                  {label}
                </Button>
                <Button size="sm" disabled={change.isPending} onClick={() => setConfirming(null)}>
                  Cancel
                </Button>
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
              <RowMenuItem onSelect={() => setConfirming({ id: post.id, kind: action.id })}>
                {action.id === "publish" ? (
                  <Send size={14} aria-hidden />
                ) : (
                  <EyeOff size={14} aria-hidden />
                )}
                {action.label}
              </RowMenuItem>
            ) : null}
            <RowMenuSeparator />
            <RowMenuItem danger onSelect={() => setConfirming({ id: post.id, kind: "delete" })}>
              <Trash2 size={14} aria-hidden />
              Delete
            </RowMenuItem>
          </RowMenu>
        );
      },
    },
  ];

  return (
    <Page>
      <PageHeader
        title="Posts"
        actions={
          <>
            {newPage.isError ? <InlineError>Could not start a page. Try again.</InlineError> : null}
            <Button
              size="sm"
              icon={FilePlus}
              disabled={newPage.isPending}
              onClick={() => newPage.mutate()}
            >
              New page
            </Button>
            <Button size="sm" icon={Trash2} onClick={() => setInTrash(true)}>
              Trash
            </Button>
          </>
        }
      />

      <SampleBanner />

      <div className="mt-4 overflow-x-auto">
        <Tabs
          label="Filter by status"
          tabs={TABS.map((item) => ({ id: item.id, label: item.label, count: counts[item.id] }))}
          value={tab}
          onChange={(id) => choose(id as PostTab)}
        />
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <SearchInput
          aria-label="Search titles"
          placeholder="Search titles"
          value={typed}
          onChange={(event) => find(event.target.value)}
        />
        {allTags.data && allTags.data.data.length > 0 ? (
          <div className="w-44">
            <Select
              aria-label="Filter by tag"
              value={tag}
              onChange={(event) => pickTag(event.target.value)}
            >
              <option value="">All tags</option>
              {allTags.data.data.map((item) => (
                <option key={item.id} value={item.slug}>
                  {item.name}
                </option>
              ))}
            </Select>
          </div>
        ) : null}
        {allCategories.data && allCategories.data.data.length > 0 ? (
          <div className="w-44">
            <Select
              aria-label="Filter by category"
              value={category}
              onChange={(event) => pickCategory(event.target.value)}
            >
              <option value="">All categories</option>
              {allCategories.data.data.map((item) => (
                <option key={item.id} value={item.slug}>
                  {item.name}
                </option>
              ))}
            </Select>
          </div>
        ) : null}
      </div>

      {change.isError ? (
        <div className="mt-3">
          <InlineError>{problemText(change.error)}</InlineError>
        </div>
      ) : null}

      {posts.isError ? (
        <div className="mt-3">
          <InlineError>{problemText(posts.error)}</InlineError>
        </div>
      ) : null}

      {items.length === 0 ? (
        <p className="mt-10 text-center text-body-sm text-muted">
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
        <div className="mt-3">
          <DataTable label="Posts" columns={columns} rows={items} rowKey={(post) => post.id} />
        </div>
      )}

      <Pager
        summary={rangeLabel(start, items.length, filtered ? null : counts[tab])}
        canPrevious={cursors.length > 1}
        canNext={Boolean(nextCursor)}
        onPrevious={() => setCursors((list) => list.slice(0, -1))}
        onNext={() => nextCursor && setCursors((list) => [...list, nextCursor])}
      />
    </Page>
  );
}
