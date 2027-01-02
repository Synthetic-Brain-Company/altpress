import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, RotateCcw, Trash2 } from "lucide-react";
import { useState } from "react";
import { rangeLabel } from "../lib/posts";
import { ApiProblem } from "../lib/settings-api";
import { deletedLabel, purgeLabel, restoredNote, TRASH_PAGE_SIZE, trashApi } from "../lib/trash";
import { DeleteForGood } from "./delete-for-good";
import { EmptyTrash } from "./empty-trash";

const PAGE_BUTTON =
  "flex h-8 items-center gap-1.5 rounded-md border border-control bg-raised px-3 text-[13px] font-medium text-ink hover:bg-hover disabled:opacity-50";
const HEADING = "text-2xl leading-8 font-semibold tracking-[-0.01em]";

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
    <button type="button" onClick={onBack} className={PAGE_BUTTON}>
      <ArrowLeft size={14} aria-hidden />
      Back to posts
    </button>
  );

  if (trash.isError && !trash.data) {
    return (
      <div className="px-8 py-6">
        <h1 className={HEADING}>Trash</h1>
        <p role="alert" className="mt-6 text-[13px] text-danger-ink">
          {problemText(trash.error)}{" "}
          <button type="button" onClick={() => trash.refetch()} className="underline">
            Try again
          </button>
        </p>
        <div className="mt-4">{back}</div>
      </div>
    );
  }
  if (trash.isPending) {
    return (
      <div className="px-8 py-6">
        <h1 className={HEADING}>Trash</h1>
        <p className="mt-6 text-[13px] text-muted">Loading the trash…</p>
      </div>
    );
  }

  const { data: items, nextCursor } = trash.data;
  const start = (cursors.length - 1) * TRASH_PAGE_SIZE;

  return (
    <div className="px-8 py-6">
      <div className="flex items-center justify-between">
        <h1 className={HEADING}>Trash</h1>
        {back}
      </div>
      <p className="mt-2 text-[13px] text-muted">
        Deleted posts stay here for 30 days. After that they are gone for good.
      </p>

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
        <p role="status" className="mt-3 text-[13px] text-success-ink">
          {restored}
        </p>
      ) : null}
      {restore.isError ? (
        <p role="alert" className="mt-3 text-xs text-danger-ink">
          {problemText(restore.error)}
        </p>
      ) : null}
      {trash.isError ? (
        <p role="alert" className="mt-3 text-xs text-danger-ink">
          {problemText(trash.error)}
        </p>
      ) : null}

      {items.length === 0 && cursors.length === 1 ? (
        <div className="mx-auto mt-24 flex max-w-sm flex-col items-center text-center">
          <span className="mb-4 inline-flex size-10 items-center justify-center rounded-lg bg-element text-muted">
            <Trash2 size={20} strokeWidth={1.5} aria-hidden />
          </span>
          <h2 className="text-base font-semibold">The trash is empty</h2>
          <p className="mt-1 text-[13px] text-muted">
            When you delete a post, it waits here for 30 days.
          </p>
        </div>
      ) : (
        <div className="relative mt-3 overflow-x-auto">
          <table className="w-full min-w-[40rem] table-fixed text-left text-[13px]">
            <thead>
              <tr className="border-b border-subtle text-xs text-muted">
                <th scope="col" className="py-2 pr-3 font-medium">
                  Title
                </th>
                <th scope="col" className="w-44 py-2 pr-3 font-medium">
                  Deleted
                </th>
                <th scope="col" className="w-52 py-2 pr-3 font-medium">
                  Time left
                </th>
                <th scope="col" className="w-72 py-2 text-right font-medium">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {items.map((post) => (
                <tr key={post.id} className="border-b border-subtle hover:bg-hover">
                  <td className="overflow-hidden py-2.5 pr-3 font-medium text-ellipsis whitespace-nowrap">
                    {post.title}
                  </td>
                  <td className="py-2.5 pr-3 whitespace-nowrap text-muted">
                    {deletedLabel(post.deletedAt)}
                  </td>
                  <td className="py-2.5 pr-3 whitespace-nowrap text-muted">
                    {purgeLabel(post.purgeAt)}
                  </td>
                  <td className="py-2.5 text-right">
                    <span className="flex flex-wrap items-start justify-end gap-2">
                      <button
                        type="button"
                        className={PAGE_BUTTON}
                        aria-label={`Restore ${post.title}`}
                        disabled={restore.isPending}
                        onClick={() => {
                          setRestored(null);
                          restore.mutate(post.id);
                        }}
                      >
                        <RotateCcw size={13} aria-hidden />
                        Restore
                      </button>
                      <DeleteForGood
                        name={post.title}
                        remove={() => trashApi.purge(post.id)}
                        onRemoved={() => {
                          setRestored(null);
                          void queryClient.invalidateQueries({ queryKey: ["posts"] });
                        }}
                      />
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="mt-3 flex items-center justify-between text-xs text-muted">
        <p>{rangeLabel(start, items.length, null)}</p>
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
