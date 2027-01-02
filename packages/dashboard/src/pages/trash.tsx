import {
  Alert,
  Button,
  type Column,
  DataTable,
  EmptyState,
  InlineError,
  Page,
  PageHeader,
  Pager,
  Skeleton,
} from "@altpress/ui";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, RotateCcw, Trash2 } from "lucide-react";
import { useState } from "react";
import { rangeLabel } from "../lib/posts";
import { ApiProblem } from "../lib/settings-api";
import {
  deletedLabel,
  purgeLabel,
  restoredNote,
  TRASH_PAGE_SIZE,
  type TrashItem,
  trashApi,
} from "../lib/trash";
import { DeleteForGood } from "./delete-for-good";
import { EmptyTrash } from "./empty-trash";

function problemText(error: unknown): string {
  return error instanceof ApiProblem
    ? error.message
    : "Something went wrong. Reload the page and try again.";
}

/** The Trash page: deleted posts, with a Restore button and the days left. */
export function Trash({ onBack }: { onBack: () => void }) {
  const queryClient = useQueryClient();
  const [cursors, setCursors] = useState<(string | null)[]>([null]);
  const [restored, setRestored] = useState<string | null>(null);
  const cursor = cursors[cursors.length - 1] ?? null;

  const trash = useQuery({
    queryKey: ["posts", "trash", cursor],
    queryFn: () => trashApi.list(cursor),
    placeholderData: keepPreviousData,
  });
  const restore = useMutation({
    mutationFn: (id: string) => trashApi.restore(id),
    onSuccess: (post) => setRestored(restoredNote(post)),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["posts"] }),
  });

  const back = (
    <Button size="sm" icon={ArrowLeft} onClick={onBack}>
      Back to posts
    </Button>
  );

  if (trash.isError && !trash.data) {
    return (
      <Page>
        <PageHeader title="Trash" actions={back} />
        <Alert
          kind="danger"
          actions={
            <Button size="sm" onClick={() => trash.refetch()}>
              Try again
            </Button>
          }
        >
          {problemText(trash.error)}
        </Alert>
      </Page>
    );
  }
  if (trash.isPending) {
    return (
      <Page>
        <PageHeader title="Trash" actions={back} />
        <Skeleton rows={4} />
      </Page>
    );
  }

  const { data: items, nextCursor } = trash.data;
  const start = (cursors.length - 1) * TRASH_PAGE_SIZE;

  const columns: Column<TrashItem>[] = [
    {
      key: "title",
      header: "Title",
      cell: (post) => <span className="font-medium">{post.title}</span>,
    },
    {
      key: "deleted",
      header: "Deleted",
      width: "w-44",
      cell: (post) => <span className="text-muted">{deletedLabel(post.deletedAt)}</span>,
    },
    {
      key: "left",
      header: "Time left",
      width: "w-52",
      cell: (post) => <span className="text-muted">{purgeLabel(post.purgeAt)}</span>,
    },
    {
      key: "actions",
      header: "Actions",
      headerHidden: true,
      align: "right",
      width: "w-72",
      wrap: true,
      cell: (post) => (
        <span className="flex flex-wrap items-start justify-end gap-2">
          <Button
            size="sm"
            icon={RotateCcw}
            aria-label={`Restore ${post.title}`}
            disabled={restore.isPending}
            onClick={() => {
              setRestored(null);
              restore.mutate(post.id);
            }}
          >
            Restore
          </Button>
          <DeleteForGood
            name={post.title}
            remove={() => trashApi.purge(post.id)}
            onRemoved={() => {
              setRestored(null);
              void queryClient.invalidateQueries({ queryKey: ["posts"] });
            }}
          />
        </span>
      ),
    },
  ];

  return (
    <Page>
      <PageHeader
        title="Trash"
        description="Deleted posts stay here for 30 days. After that they are gone for good."
        actions={back}
      />

      {items.length > 0 ? (
        <EmptyTrash
          what="posts"
          empty={() => trashApi.empty()}
          onEmptied={() => {
            setCursors([null]);
            setRestored(null);
            void queryClient.invalidateQueries({ queryKey: ["posts"] });
          }}
        />
      ) : null}

      {restored ? (
        <div className="mt-3">
          <Alert kind="success">{restored}</Alert>
        </div>
      ) : null}
      {restore.isError ? (
        <div className="mt-3">
          <InlineError>{problemText(restore.error)}</InlineError>
        </div>
      ) : null}
      {trash.isError ? (
        <div className="mt-3">
          <InlineError>{problemText(trash.error)}</InlineError>
        </div>
      ) : null}

      {items.length === 0 && cursors.length === 1 ? (
        <EmptyState icon={Trash2} title="The trash is empty">
          When you delete a post, it waits here for 30 days.
        </EmptyState>
      ) : (
        <div className="mt-3">
          <DataTable
            label="Deleted posts"
            columns={columns}
            rows={items}
            rowKey={(post) => post.id}
          />
        </div>
      )}

      <Pager
        summary={rangeLabel(start, items.length, null)}
        canPrevious={cursors.length > 1}
        canNext={Boolean(nextCursor)}
        onPrevious={() => setCursors((list) => list.slice(0, -1))}
        onNext={() => nextCursor && setCursors((list) => [...list, nextCursor])}
      />
    </Page>
  );
}
