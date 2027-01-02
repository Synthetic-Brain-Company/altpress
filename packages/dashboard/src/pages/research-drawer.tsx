import { Alert, Button, Card, Skeleton } from "@altpress/ui";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";
import { useState } from "react";
import { packDate, packToNodes, researchApi } from "../lib/research";
import { ApiProblem } from "../lib/settings-api";

function problemText(error: unknown): string {
  return error instanceof ApiProblem
    ? error.message
    : "Something went wrong. Reload the page and try again.";
}

/**
 * The Research tab of the editor's side panel. The writer opens a pack and puts its confirmed
 * facts and sources into the post as plain text blocks. `onInsert` gets the blocks, puts them in
 * the text (after the cursor, or at the end) and says where they went. It stays mounted while
 * the panel is on another tab, so the open pack is kept.
 */
export function ResearchDrawer({
  open,
  onInsert,
}: {
  /** True while the panel shows the Research tab. */
  open: boolean;
  /** Puts the blocks in the text and says where they went. */
  onInsert: (nodes: Record<string, unknown>[]) => "cursor" | "end";
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [done, setDone] = useState<"cursor" | "end" | null>(null);

  const list = useInfiniteQuery({
    queryKey: ["research-packs"],
    queryFn: ({ pageParam }) => researchApi.list(pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled: open,
  });
  const pack = useQuery({
    queryKey: ["research-pack", openId],
    queryFn: () => researchApi.get(openId ?? ""),
    enabled: open && openId !== null,
  });
  const items = list.data?.pages.flatMap((page) => page.items) ?? [];
  const nodes = pack.data ? packToNodes(pack.data) : [];

  if (!open) return null;
  return (
    <div className="flex flex-col gap-3 px-4 py-4">
      {openId === null ? (
        <>
          <p className="text-caption text-muted">
            Pick a pack to put its confirmed facts and sources into this post.
          </p>
          {list.isPending ? (
            <>
              <p role="status" className="sr-only">
                Loading packs…
              </p>
              <Skeleton rows={3} />
            </>
          ) : null}
          {list.isError ? (
            <Alert
              kind="danger"
              actions={
                <Button size="sm" onClick={() => list.refetch()}>
                  Try again
                </Button>
              }
            >
              {problemText(list.error)}
            </Alert>
          ) : null}
          {list.isSuccess && items.length === 0 ? (
            <p className="text-body-sm text-muted">
              No packs yet. Ask the Research agent a question on the Agents page first.
            </p>
          ) : null}
          {items.length > 0 ? (
            <Card padding="none">
              <ul className="divide-y divide-subtle">
                {items.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setDone(null);
                        setOpenId(item.id);
                      }}
                      className="block w-full px-4 py-3 text-left hover:bg-hover"
                    >
                      <span className="block text-body-sm font-medium text-ink">
                        {item.question}
                      </span>
                      <span className="block text-caption text-muted">
                        {packDate(item.createdAt)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}
          {list.hasNextPage ? (
            <div>
              <Button
                size="sm"
                disabled={list.isFetchingNextPage}
                onClick={() => list.fetchNextPage()}
              >
                Show more
              </Button>
            </div>
          ) : null}
        </>
      ) : (
        <>
          <div>
            <Button kind="ghost" size="sm" icon={ArrowLeft} onClick={() => setOpenId(null)}>
              All packs
            </Button>
          </div>
          {pack.isPending ? (
            <>
              <p role="status" className="sr-only">
                Loading the pack…
              </p>
              <Skeleton rows={3} />
            </>
          ) : null}
          {pack.isError ? (
            <Alert
              kind="danger"
              actions={
                <Button size="sm" onClick={() => pack.refetch()}>
                  Try again
                </Button>
              }
            >
              {problemText(pack.error)}
            </Alert>
          ) : null}
          {pack.data ? (
            <div className="flex flex-col gap-3">
              <p className="border-l-4 border-l-agent-solid pl-3 text-body-sm font-medium text-ink">
                {pack.data.question}
              </p>
              <p className="text-caption text-muted">
                By the Research agent, {packDate(pack.data.createdAt)}. It adds{" "}
                {pack.data.facts.length} {pack.data.facts.length === 1 ? "fact" : "facts"} and their
                sources after the paragraph where your cursor is, or at the end if you have not
                clicked in the text. Claims it could not confirm are left out. Check every claim
                before you publish.
              </p>
              {nodes.length === 0 ? (
                <p role="status" className="text-body-sm text-muted">
                  This pack has no confirmed fact to add.
                </p>
              ) : (
                <div>
                  <Button
                    size="sm"
                    onClick={() => {
                      setDone(onInsert(nodes));
                    }}
                  >
                    Add facts to the post
                  </Button>
                </div>
              )}
              {done ? (
                <p role="status" className="text-caption text-muted">
                  {done === "cursor"
                    ? "Added after the paragraph where your cursor was."
                    : "Added at the end of your text."}
                </p>
              ) : null}
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
