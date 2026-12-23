import { listWordpress, type WordpressList } from "@altpress/importers";
import { Link } from "@tanstack/react-router";
import { AlertTriangle, CheckCircle2, Upload } from "lucide-react";
import { useRef, useState } from "react";
import { type Outcome, outcomeSummary, pictureNote } from "../lib/substack-import";
import { importWordpressPosts, wordpressApi } from "../lib/wordpress-import";

const MAIN_BUTTON =
  "inline-flex h-8 items-center gap-1.5 rounded-md bg-accent px-3 text-[13px] font-medium text-on-accent hover:bg-accent-hover disabled:opacity-50";
const PLAIN_BUTTON =
  "inline-flex h-8 items-center gap-1.5 rounded-md border border-subtle px-3 text-[13px] hover:bg-hover";

type Stage =
  | { name: "empty" }
  | { name: "reading" }
  | { name: "ready"; found: WordpressList; file: File }
  | { name: "running"; total: number; done: number }
  | { name: "done"; outcomes: Outcome[]; stopped: "none" | "cancelled" | "failures"; total: number }
  | { name: "error"; message: string };

/** Import from WordPress: reads the export file on this computer and sends the posts one at a time. */
export function WordpressImport() {
  const [stage, setStage] = useState<Stage>({ name: "empty" });
  const cancel = useRef<AbortController | null>(null);

  async function choose(file: File | undefined) {
    if (!file) return;
    setStage({ name: "reading" });
    try {
      setStage({ name: "ready", found: await listWordpress(file), file });
    } catch (error) {
      setStage({
        name: "error",
        message:
          error instanceof Error && error.name !== "TypeError"
            ? error.message
            : "We could not read this file. Pick the .xml file you got from WordPress.",
      });
    }
  }

  async function start(found: WordpressList, file: File) {
    const control = new AbortController();
    cancel.current = control;
    const total = found.posts.length;
    setStage({ name: "running", total, done: 0 });
    const { outcomes, stopped } = await importWordpressPosts(
      file,
      found.site.url,
      wordpressApi.sendPost,
      (done) => setStage({ name: "running", total, done }),
      control.signal,
    );
    setStage({ name: "done", outcomes, stopped, total });
  }

  return (
    <section aria-labelledby="wordpress-title" className="mt-8 max-w-xl">
      <h2 id="wordpress-title" className="text-base font-semibold">
        Import from WordPress
      </h2>
      <p className="mt-1 text-[13px] text-muted">
        Every post comes in as a draft, even one that was live on WordPress. Nothing is published or
        sent. Pictures are copied from your old site into your own storage. Tags and the category
        come with the post. When you publish an imported post, its old address goes to it, so old
        links keep working. Pages and subscribers are not imported yet.
      </p>

      {stage.name === "empty" || stage.name === "error" ? (
        <div className="mt-3">
          <input
            type="file"
            accept=".xml,text/xml,application/xml"
            className="sr-only"
            id="wordpress-file"
            onChange={(event) => {
              void choose(event.target.files?.[0]);
              event.target.value = "";
            }}
          />
          <label htmlFor="wordpress-file" className={`${PLAIN_BUTTON} cursor-pointer`}>
            <Upload size={14} aria-hidden />
            Choose your WordPress export file
          </label>
          <p className="mt-2 text-xs text-muted">
            In WordPress, open Tools, then Export. Choose Posts and download the file. The file
            stays on your computer. Only the posts are sent to your site.
          </p>
          {stage.name === "error" ? (
            <p role="alert" className="mt-2 flex items-start gap-1.5 text-[13px] text-danger-ink">
              <AlertTriangle size={14} aria-hidden className="mt-0.5 shrink-0" />
              {stage.message}
            </p>
          ) : null}
        </div>
      ) : null}

      {stage.name === "reading" ? (
        <p className="mt-3 text-[13px] text-muted">Reading the file…</p>
      ) : null}

      {stage.name === "ready" ? (
        <div className="mt-3">
          <p className="text-[13px]" aria-live="polite">
            {stage.found.posts.length === 0
              ? "This file has no posts to import."
              : `Found ${stage.found.posts.length} ${stage.found.posts.length === 1 ? "post" : "posts"} from ${stage.found.site.host} in ${stage.file.name}.`}
          </p>
          {stage.found.posts.length > 0 ? (
            <p className="mt-1 text-xs text-muted">
              Pictures are copied only from {stage.found.site.host}. Pictures kept on other sites
              are left out.
            </p>
          ) : null}
          {stage.found.skipped.length > 0 ? (
            <details className="mt-2 text-xs text-muted">
              <summary className="cursor-pointer">{stage.found.skipped.length} left out</summary>
              <ul className="mt-1 list-disc pl-5">
                {stage.found.skipped.map((item) => (
                  <li key={`${item.title}-${item.reason}`}>
                    {item.title}: {item.reason}
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
          <div className="mt-3 flex gap-2">
            {stage.found.posts.length > 0 ? (
              <button
                type="button"
                className={MAIN_BUTTON}
                onClick={() => void start(stage.found, stage.file)}
              >
                Import {stage.found.posts.length}{" "}
                {stage.found.posts.length === 1 ? "post" : "posts"} as drafts
              </button>
            ) : null}
            <button
              type="button"
              className={PLAIN_BUTTON}
              onClick={() => setStage({ name: "empty" })}
            >
              Choose another file
            </button>
          </div>
        </div>
      ) : null}

      {stage.name === "running" ? (
        <div className="mt-3">
          <p className="text-[13px]" aria-live="polite">
            Importing {Math.min(stage.done + 1, stage.total)} of {stage.total}…
          </p>
          <progress className="mt-2 h-2 w-full" max={stage.total} value={stage.done}>
            {stage.done} of {stage.total}
          </progress>
          <p className="mt-2 text-xs text-muted">Keep this page open until it is done.</p>
          <button
            type="button"
            className={`${PLAIN_BUTTON} mt-2`}
            onClick={() => cancel.current?.abort()}
          >
            Stop after this post
          </button>
        </div>
      ) : null}

      {stage.name === "done" ? (
        <Done stage={stage} onAgain={() => setStage({ name: "empty" })} />
      ) : null}
    </section>
  );
}

function Done({
  stage,
  onAgain,
}: {
  stage: Extract<Stage, { name: "done" }>;
  onAgain: () => void;
}) {
  const failed = stage.outcomes.filter((item) => item.status === "failed");
  const note = pictureNote(stage.outcomes);
  return (
    <div className="mt-3" aria-live="polite">
      <p className="flex items-start gap-1.5 text-[13px]">
        <CheckCircle2 size={14} aria-hidden className="mt-0.5 shrink-0" />
        {outcomeSummary(stage.outcomes)}
      </p>
      {stage.stopped === "cancelled" ? (
        <p className="mt-1 text-xs text-muted">
          You stopped it after {stage.outcomes.length} of {stage.total}. Choose the file again to
          carry on. Posts that are already in are not added twice.
        </p>
      ) : null}
      {stage.stopped === "failures" ? (
        <p role="alert" className="mt-1 text-[13px] text-danger-ink">
          It stopped early, because several posts in a row failed or the file could not be read to
          the end. Fix the problem below, then choose the file again. Posts that are already in are
          not added twice.
        </p>
      ) : null}
      {note ? <p className="mt-1 text-xs text-muted">{note}</p> : null}
      {failed.length > 0 ? (
        <ul className="mt-2 list-disc pl-5 text-xs text-danger-ink">
          {failed.map((item) => (
            <li key={item.sourceId}>
              {item.title}: {item.message}
            </li>
          ))}
        </ul>
      ) : null}
      <div className="mt-3 flex gap-2">
        <Link to="/posts" className={MAIN_BUTTON}>
          Open your posts
        </Link>
        <button type="button" className={PLAIN_BUTTON} onClick={onAgain}>
          Import another file
        </button>
      </div>
    </div>
  );
}
