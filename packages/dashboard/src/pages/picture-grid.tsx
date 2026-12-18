import { useInfiniteQuery } from "@tanstack/react-query";
import { allItems, type LibraryItem, libraryApi, pictureMeta } from "../lib/library";
import { ApiProblem } from "../lib/settings-api";

const BUTTON =
  "flex h-8 items-center rounded-md border border-control bg-raised px-3 text-[13px] font-medium text-ink hover:bg-hover disabled:opacity-50";

function problemText(error: unknown): string {
  return error instanceof ApiProblem
    ? error.message
    : "Something went wrong. Reload the page and try again.";
}

/**
 * The pictures that were uploaded, newest first, as a grid of buttons. Used by the Media page and
 * by the cover picker. `onPick` is called with the picture that was chosen.
 */
export function PictureGrid({
  onPick,
  pageSize,
  selectedId,
  disabled = false,
  columns = "grid-cols-3 sm:grid-cols-4 lg:grid-cols-6",
  emptyText,
}: {
  onPick?: (picture: LibraryItem) => void;
  pageSize: number;
  selectedId?: string;
  disabled?: boolean;
  columns?: string;
  emptyText: string;
}) {
  const library = useInfiniteQuery({
    queryKey: ["media", pageSize],
    queryFn: ({ pageParam }) => libraryApi.list(pageParam, pageSize),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
  });

  if (library.isPending) return <p className="text-[13px] text-muted">Loading pictures…</p>;
  if (library.isError && !library.data) {
    return (
      <p role="alert" className="text-[13px] text-danger-ink">
        {problemText(library.error)}{" "}
        <button type="button" onClick={() => library.refetch()} className="underline">
          Try again
        </button>
      </p>
    );
  }

  const items = allItems(library.data?.pages);
  if (items.length === 0) return <p className="text-[13px] text-muted">{emptyText}</p>;

  return (
    <div>
      <ul className={`grid gap-3 ${columns}`}>
        {items.map((picture) => {
          const image = (
            <img
              src={picture.url}
              width={picture.width}
              height={picture.height}
              alt={onPick ? "" : picture.filename}
              loading="lazy"
              className="aspect-square w-full rounded-md border border-subtle bg-element object-cover"
            />
          );
          return (
            <li key={picture.id} className="min-w-0">
              {onPick ? (
                <button
                  type="button"
                  disabled={disabled}
                  aria-label={`Use ${picture.filename}`}
                  aria-pressed={picture.id === selectedId}
                  onClick={() => onPick(picture)}
                  className={`block w-full rounded-md text-left focus-visible:outline-2 disabled:opacity-50 ${
                    picture.id === selectedId ? "ring-2 ring-accent" : ""
                  }`}
                >
                  {image}
                </button>
              ) : (
                image
              )}
              <p className="mt-1 overflow-hidden text-xs font-medium text-ellipsis whitespace-nowrap">
                {picture.filename}
              </p>
              <p className="text-xs text-muted">{pictureMeta(picture)}</p>
            </li>
          );
        })}
      </ul>
      {library.isError ? (
        <p role="alert" className="mt-3 text-xs text-danger-ink">
          {problemText(library.error)}
        </p>
      ) : null}
      {library.hasNextPage ? (
        <button
          type="button"
          className={`${BUTTON} mt-4`}
          disabled={library.isFetchingNextPage}
          onClick={() => library.fetchNextPage()}
        >
          {library.isFetchingNextPage ? "Loading…" : "Show more"}
        </button>
      ) : null}
    </div>
  );
}
