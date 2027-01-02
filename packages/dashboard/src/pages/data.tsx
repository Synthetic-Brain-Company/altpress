import {
  Alert,
  Button,
  buttonClass,
  Card,
  CardHeader,
  Checkbox,
  InlineError,
  List,
  Page,
  PageHeader,
  Skeleton,
} from "@altpress/ui";
import { useQuery } from "@tanstack/react-query";
import { Download } from "lucide-react";
import { useState } from "react";
import { authClient } from "../lib/auth-client";
import { backupDayLabel, backupPlan, backupStatus, backupsApi, backupUrl } from "../lib/backups";
import { canExportSite, exportApi, exportParts, exportZipUrl, sizeLabel } from "../lib/export";
import { hasSamples, samplesApi } from "../lib/samples";
import { ApiProblem } from "../lib/settings-api";
import { ConfirmInvites } from "./confirm-invites";
import { CsvSubscribersImport } from "./csv-subscribers";
import { SubstackImport } from "./substack-import";
import { SubstackSubscribersImport } from "./substack-subscribers";
import { WordpressImport } from "./wordpress-import";

function problemText(error: unknown): string {
  return error instanceof ApiProblem
    ? error.message
    : "Something went wrong. Reload the page and try again.";
}

/** Import and export. Substack and WordPress posts, and subscribers from Substack or a CSV file, can be imported. */
export function DataPage() {
  const session = useQuery({
    queryKey: ["session"],
    queryFn: async () => (await authClient().getSession()).data,
  });
  const mayExport = canExportSite((session.data?.user as { role?: unknown } | undefined)?.role);
  // Sample posts are in the zip only when the owner ticks the box. It is off by default (D-151).
  const [includeSamples, setIncludeSamples] = useState(false);
  const samples = useQuery({
    queryKey: ["samples"],
    queryFn: samplesApi.summary,
    enabled: mayExport,
    retry: false,
  });
  const askSamples = hasSamples(samples.data);
  const summary = useQuery({
    queryKey: ["export", "summary", askSamples && includeSamples],
    queryFn: () => exportApi.summary(askSamples && includeSamples),
    enabled: mayExport,
  });

  const backups = useQuery({
    queryKey: ["backups"],
    queryFn: backupsApi.list,
    enabled: mayExport,
  });

  return (
    <Page width="form">
      <PageHeader
        title="Import and export"
        description="Your words and your list are yours. Take them with you whenever you want."
      />

      <div className="grid grid-cols-1 gap-4">
        <section aria-labelledby="export-title">
          <Card>
            <CardHeader id="export-title" as="h2" title="Export everything" />
            {session.isPending ? (
              <>
                <p role="status" className="sr-only">
                  Loading…
                </p>
                <Skeleton rows={3} />
              </>
            ) : null}
            {!session.isPending && !mayExport ? (
              <p className="text-body-sm text-muted">
                Only the owner can export the site. The file holds every subscriber's email address.
              </p>
            ) : null}
            {mayExport ? (
              <>
                <p className="text-body-sm text-muted">
                  One zip file. You can open every file in it without AltPress or an account.
                </p>
                {summary.isPending ? (
                  <div className="mt-3">
                    <p className="text-body-sm text-muted">Counting what is in your site…</p>
                    <Skeleton rows={2} />
                  </div>
                ) : null}
                {summary.isError ? (
                  <div className="mt-3">
                    <Alert
                      kind="danger"
                      actions={
                        <Button size="sm" onClick={() => summary.refetch()}>
                          Try again
                        </Button>
                      }
                    >
                      {problemText(summary.error)}
                    </Alert>
                  </div>
                ) : null}
                {summary.data ? (
                  <>
                    {askSamples ? (
                      <label
                        htmlFor="include-samples"
                        className="mt-3 flex items-center gap-2 text-body-sm"
                      >
                        <Checkbox
                          id="include-samples"
                          checked={includeSamples}
                          onChange={(event) => setIncludeSamples(event.target.checked)}
                        />
                        Include sample posts
                      </label>
                    ) : null}
                    <div className="mt-3">
                      <List
                        items={exportParts(summary.data).map((part) => ({
                          id: part.name,
                          title: `${part.name}, ${part.format}`,
                          meta: part.size,
                        }))}
                      />
                    </div>
                    {summary.data.problem ? (
                      <div className="mt-3">
                        <InlineError>{summary.data.problem}</InlineError>
                      </div>
                    ) : (
                      <>
                        <p className="mt-3 text-caption text-muted">
                          The zip is made while it downloads. A big site can take a few minutes.
                          Keep this tab open. The file holds every subscriber's email address, so
                          keep it private.
                        </p>
                        <p className="mt-3">
                          <a
                            href={exportZipUrl(askSamples && includeSamples)}
                            download
                            className={buttonClass({ kind: "primary", size: "sm" })}
                          >
                            <Download size={16} aria-hidden />
                            Download everything (zip)
                          </a>
                        </p>
                      </>
                    )}
                  </>
                ) : null}
              </>
            ) : null}
          </Card>
        </section>

        {mayExport ? (
          <section aria-labelledby="backup-title">
            <Card>
              <CardHeader id="backup-title" as="h2" title="Nightly backup" />
              {backups.isPending ? (
                <>
                  <p role="status" className="sr-only">
                    Loading…
                  </p>
                  <Skeleton rows={3} />
                </>
              ) : null}
              {backups.isError ? (
                <Alert
                  kind="danger"
                  actions={
                    <Button size="sm" onClick={() => backups.refetch()}>
                      Try again
                    </Button>
                  }
                >
                  {problemText(backups.error)}
                </Alert>
              ) : null}
              {backups.data ? (
                <>
                  <p className="text-body-sm text-muted">{backupStatus(backups.data)}</p>
                  <p className="mt-1 text-caption text-muted">
                    {backupPlan(backups.data)} A backup holds your database, with every subscriber's
                    email address. It does not hold pictures. Keep it private.
                  </p>
                  {backups.data.data.length > 0 ? (
                    <div className="mt-3">
                      <List
                        items={backups.data.data.map((item) => ({
                          id: item.date,
                          title: backupDayLabel(item.date),
                          meta: sizeLabel(item.size),
                          action: (
                            <a
                              href={backupUrl(item.date)}
                              download
                              className="inline-flex items-center gap-1 text-body-sm text-accent-ink underline"
                            >
                              <Download size={14} aria-hidden />
                              Download
                              <span className="sr-only">
                                {" "}
                                the backup of {backupDayLabel(item.date)}
                              </span>
                            </a>
                          ),
                        }))}
                      />
                    </div>
                  ) : null}
                </>
              ) : null}
            </Card>
          </section>
        ) : null}

        {mayExport ? (
          <>
            <SubstackImport />
            <SubstackSubscribersImport />
            <CsvSubscribersImport />
            <ConfirmInvites />
            <WordpressImport />
          </>
        ) : (
          <section aria-labelledby="import-title">
            <Card>
              <CardHeader id="import-title" as="h2" title="Import" />
              <p className="text-body-sm text-muted">Only the owner can import posts.</p>
            </Card>
          </section>
        )}
      </div>
    </Page>
  );
}
