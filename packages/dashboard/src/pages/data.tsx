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

const HEADING = "text-2xl leading-8 font-semibold tracking-[-0.01em]";
const MAIN_BUTTON =
  "inline-flex h-8 items-center gap-1.5 rounded-md bg-accent px-3 text-[13px] font-medium text-on-accent hover:bg-accent-hover";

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
    <div className="px-8 py-6">
      <h1 className={HEADING}>Import and export</h1>
      <p className="mt-1 text-[13px] text-muted">
        Your words and your list are yours. Take them with you whenever you want.
      </p>

      <section aria-labelledby="export-title" className="mt-6 max-w-xl">
        <h2 id="export-title" className="text-base font-semibold">
          Export everything
        </h2>
        {session.isPending ? <p className="mt-2 text-[13px] text-muted">Loading…</p> : null}
        {!session.isPending && !mayExport ? (
          <p className="mt-2 text-[13px] text-muted">
            Only the owner can export the site. The file holds every subscriber's email address.
          </p>
        ) : null}
        {mayExport ? (
          <>
            <p className="mt-1 text-[13px] text-muted">
              One zip file. You can open every file in it without AltPress or an account.
            </p>
            {summary.isPending ? (
              <p className="mt-3 text-[13px] text-muted">Counting what is in your site…</p>
            ) : null}
            {summary.isError ? (
              <p role="alert" className="mt-3 text-[13px] text-danger-ink">
                {problemText(summary.error)}{" "}
                <button type="button" onClick={() => summary.refetch()} className="underline">
                  Try again
                </button>
              </p>
            ) : null}
            {summary.data ? (
              <>
                {askSamples ? (
                  <label className="mt-3 flex items-center gap-2 text-[13px]">
                    <input
                      type="checkbox"
                      checked={includeSamples}
                      onChange={(event) => setIncludeSamples(event.target.checked)}
                    />
                    Include sample posts
                  </label>
                ) : null}
                <ul className="mt-3 divide-y divide-subtle rounded-md border border-subtle text-[13px]">
                  {exportParts(summary.data).map((part) => (
                    <li key={part.name} className="flex justify-between gap-4 px-3 py-2">
                      <span>
                        <span className="font-medium">{part.name}</span>
                        <span className="block text-xs text-muted">{part.format}</span>
                      </span>
                      <span className="text-right text-muted">{part.size}</span>
                    </li>
                  ))}
                </ul>
                {summary.data.problem ? (
                  <p role="alert" className="mt-3 text-[13px] text-danger-ink">
                    {summary.data.problem}
                  </p>
                ) : (
                  <>
                    <p className="mt-3 text-xs text-muted">
                      The zip is made while it downloads. A big site can take a few minutes. Keep
                      this tab open. The file holds every subscriber's email address, so keep it
                      private.
                    </p>
                    <p className="mt-3">
                      <a
                        href={exportZipUrl(askSamples && includeSamples)}
                        download
                        className={MAIN_BUTTON}
                      >
                        <Download size={14} aria-hidden />
                        Download everything (zip)
                      </a>
                    </p>
                  </>
                )}
              </>
            ) : null}
          </>
        ) : null}
      </section>

      {mayExport ? (
        <section aria-labelledby="backup-title" className="mt-8 max-w-xl">
          <h2 id="backup-title" className="text-base font-semibold">
            Nightly backup
          </h2>
          {backups.isPending ? <p className="mt-1 text-[13px] text-muted">Loading…</p> : null}
          {backups.isError ? (
            <p role="alert" className="mt-1 text-[13px] text-danger-ink">
              {problemText(backups.error)}{" "}
              <button type="button" onClick={() => backups.refetch()} className="underline">
                Try again
              </button>
            </p>
          ) : null}
          {backups.data ? (
            <>
              <p className="mt-1 text-[13px] text-muted">{backupStatus(backups.data)}</p>
              <p className="mt-1 text-xs text-muted">
                {backupPlan(backups.data)} A backup holds your database, with every subscriber's
                email address. It does not hold pictures. Keep it private.
              </p>
              {backups.data.data.length > 0 ? (
                <ul className="mt-3 divide-y divide-subtle rounded-md border border-subtle text-[13px]">
                  {backups.data.data.map((item) => (
                    <li
                      key={item.date}
                      className="flex items-center justify-between gap-4 px-3 py-2"
                    >
                      <span>
                        {backupDayLabel(item.date)}
                        <span className="ml-2 text-xs text-muted">{sizeLabel(item.size)}</span>
                      </span>
                      <a
                        href={backupUrl(item.date)}
                        download
                        className="inline-flex items-center gap-1 text-xs text-accent-ink underline"
                      >
                        <Download size={12} aria-hidden />
                        Download
                        <span className="sr-only"> the backup of {backupDayLabel(item.date)}</span>
                      </a>
                    </li>
                  ))}
                </ul>
              ) : null}
            </>
          ) : null}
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
        <section aria-labelledby="import-title" className="mt-8 max-w-xl">
          <h2 id="import-title" className="text-base font-semibold">
            Import
          </h2>
          <p className="mt-1 text-[13px] text-muted">Only the owner can import posts.</p>
        </section>
      )}
    </div>
  );
}
