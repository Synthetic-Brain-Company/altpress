import { Alert, Button, Drawer, Skeleton } from "@altpress/ui";
import { useQuery } from "@tanstack/react-query";
import { StatusChip } from "../components/status-chip";
import { ApiProblem } from "../lib/settings-api";
import { dayLabel, sourceLabel, subscribersApi, timelineText } from "../lib/subscribers";

function problemText(error: unknown): string {
  return error instanceof ApiProblem
    ? error.message
    : "Something went wrong. Reload the page and try again.";
}

/**
 * The reader profile (docs/SCREENS.md, screen 13): a drawer with one reader's status, how they
 * joined and a timeline of what we keep. Opens and reads are not counted yet, and the drawer says
 * so instead of showing zeros. `id` is the reader to show, or null when the drawer is shut.
 */
export function ReaderDrawer({ id, onClose }: { id: string | null; onClose: () => void }) {
  const open = id !== null;
  const reader = useQuery({
    queryKey: ["subscribers", "profile", id],
    queryFn: () => subscribersApi.get(id ?? ""),
    enabled: open,
  });

  const item = reader.data;
  return (
    <Drawer open={open} title="Reader" onClose={onClose} closeLabel="Close reader panel">
      <div className="flex flex-col gap-5 text-body-sm">
        {reader.isPending ? (
          <>
            <p className="sr-only">Loading this reader…</p>
            <Skeleton rows={3} />
          </>
        ) : null}
        {reader.isError ? (
          <Alert
            kind="danger"
            actions={
              <Button size="sm" onClick={() => reader.refetch()}>
                Try again
              </Button>
            }
          >
            {problemText(reader.error)}
          </Alert>
        ) : null}
        {item ? (
          <>
            <div>
              <p className="text-body font-semibold break-all text-ink">{item.email}</p>
              <div className="mt-2">
                <StatusChip status={item.status} />
              </div>
            </div>

            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2">
              <dt className="text-muted">Came from</dt>
              <dd>{sourceLabel(item.source)}</dd>
              <dt className="text-muted">Asked to join</dt>
              <dd>{dayLabel(item.joinedAt)}</dd>
              <dt className="text-muted">Confirmed</dt>
              <dd>{item.confirmedAt ? dayLabel(item.confirmedAt) : "Not yet"}</dd>
              <dt className="text-muted">Reading insights</dt>
              <dd>{item.readingInsights ? "Agreed" : "Not agreed"}</dd>
            </dl>

            <p className="rounded-md border border-subtle bg-sunken p-3 text-caption text-muted">
              Emails opened and posts read to the end are not counted yet. They come with reading
              insights, and only for readers who agreed.
            </p>

            <section aria-labelledby="reader-timeline">
              <h3 id="reader-timeline" className="text-body font-semibold text-ink">
                Timeline
              </h3>
              <ol className="mt-2 flex flex-col gap-2 border-l border-subtle pl-3">
                {item.timeline.map((event) => (
                  <li key={`${event.kind}-${event.at}`}>
                    <p>{timelineText(event.kind)}</p>
                    <p className="text-caption text-muted">{dayLabel(event.at)}</p>
                  </li>
                ))}
              </ol>
            </section>
          </>
        ) : null}
      </div>
    </Drawer>
  );
}
