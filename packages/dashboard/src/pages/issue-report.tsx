import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { IssueStatusChip } from "../components/issue-status-chip";
import { linkRows, NOT_COUNTED_YET, reportNumbers } from "../lib/issue-report";
import { issuesApi, issueWhen } from "../lib/issues";
import { ApiProblem } from "../lib/settings-api";

const HEADING = "text-2xl leading-8 font-semibold tracking-[-0.01em]";

function problemText(error: unknown): string {
  return error instanceof ApiProblem
    ? error.message
    : "Something went wrong. Reload the page and try again.";
}

/**
 * The report of one sent email (docs/SCREENS.md, screen 11, the email half): who it went to, what
 * Resend reported, the verified clicks and each link. What needs analytics is named, not faked.
 */
export function IssueReportPage({ id }: { id: string }) {
  const report = useQuery({
    queryKey: ["issues", "report", id],
    queryFn: () => issuesApi.report(id),
  });
  const data = report.data;
  const numbers = data ? reportNumbers(data) : [];
  const rows = data ? linkRows(data) : [];

  return (
    <div className="px-8 py-6">
      <Link
        to="/newsletter"
        className="mb-3 inline-flex items-center gap-1.5 text-[13px] text-accent-ink underline"
      >
        <ArrowLeft size={14} aria-hidden />
        Back to newsletter
      </Link>

      {report.isPending ? <p className="text-[13px] text-muted">Loading the report…</p> : null}
      {report.isError ? (
        <p role="alert" className="text-[13px] text-danger-ink">
          {problemText(report.error)}{" "}
          <button type="button" onClick={() => report.refetch()} className="underline">
            Try again
          </button>
        </p>
      ) : null}

      {data ? (
        <>
          <h1 className={HEADING}>{data.postTitle}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-3 text-[13px] text-muted">
            <IssueStatusChip item={data} />
            <span>{issueWhen(data)}</span>
            <Link
              to="/posts/$id"
              params={{ id: data.postId }}
              className="text-accent-ink underline"
            >
              Open the post
            </Link>
          </div>

          {data.status === "failed" && data.failure ? (
            <p role="alert" className="mt-4 text-[13px] text-danger-ink">
              {data.failure}
            </p>
          ) : null}
          {data.status !== "sent" && data.status !== "failed" ? (
            <p className="mt-4 text-[13px] text-muted">
              The numbers appear here once the email has been sent.
            </p>
          ) : null}

          {numbers.length > 0 ? (
            <ul className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
              {numbers.map((number) => (
                <li key={number.label} className="rounded-lg border border-subtle bg-raised p-4">
                  <p className="text-xs text-muted">{number.label}</p>
                  <p className="mt-1 text-xl font-semibold text-ink">{number.value}</p>
                  <p className="mt-1 text-xs text-muted">{number.note}</p>
                </li>
              ))}
            </ul>
          ) : null}

          {data.status === "sent" ? (
            <section aria-labelledby="links-title" className="mt-8">
              <h2 id="links-title" className="text-base font-semibold">
                Links people clicked
              </h2>
              {rows.length === 0 ? (
                <p className="mt-2 text-[13px] text-muted">This email had no links to count.</p>
              ) : (
                <table className="mt-2 w-full table-fixed text-left text-[13px]">
                  <thead>
                    <tr className="border-b border-subtle text-xs text-muted">
                      <th scope="col" className="py-2 pr-3 font-medium">
                        Link
                      </th>
                      <th scope="col" className="w-28 py-2 pr-3 text-right font-medium">
                        Verified clicks
                      </th>
                      <th scope="col" className="w-20 py-2 pr-3 text-right font-medium">
                        Share
                      </th>
                      <th scope="col" className="w-32 py-2 text-right font-medium">
                        Mail scanner
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row) => (
                      <tr key={row.position} className="border-b border-subtle">
                        <td
                          className="overflow-hidden py-2.5 pr-3 text-ellipsis whitespace-nowrap"
                          title={row.url}
                        >
                          {row.shown}
                        </td>
                        <td className="py-2.5 pr-3 text-right">
                          {row.clicks.toLocaleString("en-US")}
                        </td>
                        <td className="py-2.5 pr-3 text-right">{row.share}%</td>
                        <td className="py-2.5 text-right text-muted">
                          {row.scanner.toLocaleString("en-US")}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              <p className="mt-2 max-w-xl text-xs text-muted">
                Verified clicks leave out clicks that look like a mail scanner. Those are counted
                apart, so you know how sure the number is.
              </p>
            </section>
          ) : null}

          <section aria-labelledby="not-counted-title" className="mt-8">
            <h2 id="not-counted-title" className="text-base font-semibold">
              Not counted yet
            </h2>
            <ul className="mt-2 flex list-disc flex-col gap-1 pl-5 text-[13px] text-muted">
              {NOT_COUNTED_YET.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
            <p className="mt-2 max-w-xl text-xs text-muted">
              These need the analytics part of AltPress, which is not built yet.
            </p>
          </section>
        </>
      ) : null}
    </div>
  );
}
