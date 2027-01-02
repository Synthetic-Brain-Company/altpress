import {
  Alert,
  Button,
  Card,
  type Column,
  DataTable,
  Page,
  PageHeader,
  SectionHeader,
  Skeleton,
} from "@altpress/ui";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { IssueStatusChip } from "../components/issue-status-chip";
import { type LinkRow, linkRows, NOT_COUNTED_YET, reportNumbers } from "../lib/issue-report";
import { issuesApi, issueWhen } from "../lib/issues";
import { ApiProblem } from "../lib/settings-api";

function problemText(error: unknown): string {
  return error instanceof ApiProblem
    ? error.message
    : "Something went wrong. Reload the page and try again.";
}

const LINK_COLUMNS: Column<LinkRow>[] = [
  {
    key: "link",
    header: "Link",
    cell: (row) => <span title={row.url}>{row.shown}</span>,
  },
  {
    key: "clicks",
    header: "Verified clicks",
    align: "right",
    width: "w-36",
    cell: (row) => row.clicks.toLocaleString("en-US"),
  },
  {
    key: "share",
    header: "Share",
    align: "right",
    width: "w-24",
    cell: (row) => `${row.share}%`,
  },
  {
    key: "scanner",
    header: "Mail scanner",
    align: "right",
    width: "w-36",
    cell: (row) => <span className="text-muted">{row.scanner.toLocaleString("en-US")}</span>,
  },
];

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
    <Page width="form">
      <PageHeader
        title={data ? data.postTitle : "Email report"}
        back={
          <Link to="/newsletter" className="inline-flex items-center gap-1.5 underline">
            <ArrowLeft size={14} aria-hidden />
            Back to newsletter
          </Link>
        }
        meta={
          data ? (
            <>
              <IssueStatusChip item={data} />
              <span>{issueWhen(data)}</span>
              <Link
                to="/posts/$id"
                params={{ id: data.postId }}
                className="text-accent-ink underline"
              >
                Open the post
              </Link>
            </>
          ) : undefined
        }
      />

      {report.isPending ? <Skeleton rows={3} /> : null}
      {report.isError ? (
        <Alert
          kind="danger"
          actions={
            <Button size="sm" onClick={() => report.refetch()}>
              Try again
            </Button>
          }
        >
          {problemText(report.error)}
        </Alert>
      ) : null}

      {data ? (
        <>
          {data.status === "failed" && data.failure ? (
            <Alert kind="danger">{data.failure}</Alert>
          ) : null}
          {data.status !== "sent" && data.status !== "failed" ? (
            <p className="text-body-sm text-muted">
              The numbers appear here once the email has been sent.
            </p>
          ) : null}

          {numbers.length > 0 ? (
            <ul className="mt-5 grid gap-3 sm:grid-cols-2">
              {numbers.map((number) => (
                <li key={number.label}>
                  <Card>
                    <p className="text-body-sm text-muted">{number.label}</p>
                    <p className="mt-1 text-heading-md text-ink">{number.value}</p>
                    <p className="mt-1 text-caption text-muted">{number.note}</p>
                  </Card>
                </li>
              ))}
            </ul>
          ) : null}

          {data.status === "sent" ? (
            <section className="mt-8">
              <SectionHeader title="Links people clicked" />
              {rows.length === 0 ? (
                <p className="text-body-sm text-muted">This email had no links to count.</p>
              ) : (
                <DataTable
                  label="Links people clicked"
                  columns={LINK_COLUMNS}
                  rows={rows}
                  rowKey={(row) => String(row.position)}
                />
              )}
              <p className="mt-2 max-w-xl text-caption text-muted">
                Verified clicks leave out clicks that look like a mail scanner. Those are counted
                apart, so you know how sure the number is.
              </p>
            </section>
          ) : null}

          <section className="mt-8">
            <SectionHeader title="Not counted yet" />
            <ul className="flex list-disc flex-col gap-1 pl-5 text-body-sm text-muted">
              {NOT_COUNTED_YET.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
            <p className="mt-2 max-w-xl text-caption text-muted">
              These need the analytics part of AltPress, which is not built yet.
            </p>
          </section>
        </>
      ) : null}
    </Page>
  );
}
