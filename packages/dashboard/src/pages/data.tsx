import { useQuery } from "@tanstack/react-query";
import { Download } from "lucide-react";
import { authClient } from "../lib/auth-client";
import { canExportSite, EXPORT_ZIP_URL, exportApi, exportParts } from "../lib/export";
import { ApiProblem } from "../lib/settings-api";

const HEADING = "text-2xl leading-8 font-semibold tracking-[-0.01em]";
const MAIN_BUTTON =
  "inline-flex h-8 items-center gap-1.5 rounded-md bg-accent px-3 text-[13px] font-medium text-on-accent hover:bg-accent-hover";

function problemText(error: unknown): string {
  return error instanceof ApiProblem
    ? error.message
    : "Something went wrong. Reload the page and try again.";
}

/** Import and export. Export is built. Import comes later. */
export function DataPage() {
  const session = useQuery({
    queryKey: ["session"],
    queryFn: async () => (await authClient().getSession()).data,
  });
  const mayExport = canExportSite((session.data?.user as { role?: unknown } | undefined)?.role);
  const summary = useQuery({
    queryKey: ["export", "summary"],
    queryFn: exportApi.summary,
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
                      <a href={EXPORT_ZIP_URL} download className={MAIN_BUTTON}>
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

      <section aria-labelledby="import-title" className="mt-8 max-w-xl">
        <h2 id="import-title" className="text-base font-semibold">
          Import
        </h2>
        <p className="mt-1 text-[13px] text-muted">
          Importing from Substack and WordPress is not built yet. It comes in a later release.
        </p>
      </section>
    </div>
  );
}
