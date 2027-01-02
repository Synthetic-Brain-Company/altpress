import { listSubstackPosts, type SubstackExport } from "@altpress/importers";
import { Button, buttonClass, Card, CardHeader, FileButton, InlineError } from "@altpress/ui";
import { Link } from "@tanstack/react-router";
import { CheckCircle2 } from "lucide-react";
import { useRef, useState } from "react";
import {
  importApi,
  importPosts,
  type Outcome,
  outcomeSummary,
  pictureNote,
} from "../lib/substack-import";

type Stage =
  | { name: "empty" }
  | { name: "reading" }
  | { name: "ready"; found: SubstackExport; file: File }
  | { name: "running"; total: number; done: number }
  | { name: "done"; outcomes: Outcome[]; stopped: "none" | "cancelled" | "failures"; total: number }
  | { name: "error"; message: string };

/** Import from Substack: reads the export zip on this computer and sends the posts one at a time. */
export function SubstackImport() {
  const [stage, setStage] = useState<Stage>({ name: "empty" });
  const cancel = useRef<AbortController | null>(null);

  async function choose(file: File | undefined) {
    if (!file) return;
    setStage({ name: "reading" });
    try {
      const found = await listSubstackPosts(file);
      setStage({ name: "ready", found, file });
    } catch (error) {
      setStage({
        name: "error",
        message:
          error instanceof Error && error.name !== "TypeError"
            ? error.message
            : "We could not read this file. Pick the zip file you got from Substack.",
      });
    }
  }

  async function start(found: SubstackExport) {
    const control = new AbortController();
    cancel.current = control;
    setStage({ name: "running", total: found.posts.length, done: 0 });
    const { outcomes, stopped } = await importPosts(
      found.posts,
      found.html,
      importApi.sendPost,
      (done) => setStage({ name: "running", total: found.posts.length, done }),
      control.signal,
    );
    setStage({ name: "done", outcomes, stopped, total: found.posts.length });
  }

  return (
    <section aria-labelledby="substack-title">
      <Card>
        <CardHeader id="substack-title" as="h2" title="Import from Substack" />
        <p className="text-body-sm text-muted">
          Every post comes in as a draft. Nothing is published or sent. Pictures are copied into
          your own storage. Your Substack stays as it is. When you publish an imported post, its old
          Substack address (like /p/my-post) goes to it, so old links keep working. Your subscribers
          have their own card below.
        </p>

        {stage.name === "empty" || stage.name === "error" ? (
          <div className="mt-3">
            <FileButton
              id="substack-file"
              accept=".zip,application/zip"
              onFile={(file) => void choose(file)}
            >
              Choose your Substack zip file
            </FileButton>
            <p className="mt-2 text-caption text-muted">
              In Substack, open Settings, then Exports, and download the file. The file stays on
              your computer. Only the posts are sent to your site.
            </p>
            {stage.name === "error" ? (
              <div className="mt-2">
                <InlineError>{stage.message}</InlineError>
              </div>
            ) : null}
          </div>
        ) : null}

        {stage.name === "reading" ? (
          <p className="mt-3 text-body-sm text-muted">Reading the file…</p>
        ) : null}

        {stage.name === "ready" ? (
          <div className="mt-3">
            <p className="text-body-sm" aria-live="polite">
              {stage.found.posts.length === 0
                ? "This file has no posts to import."
                : `Found ${stage.found.posts.length} ${stage.found.posts.length === 1 ? "post" : "posts"} in ${stage.file.name}.`}
            </p>
            {stage.found.skipped.length > 0 ? (
              <details className="mt-2 text-caption text-muted">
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
                <Button kind="primary" size="sm" onClick={() => void start(stage.found)}>
                  Import {stage.found.posts.length}{" "}
                  {stage.found.posts.length === 1 ? "post" : "posts"} as drafts
                </Button>
              ) : null}
              <Button size="sm" onClick={() => setStage({ name: "empty" })}>
                Choose another file
              </Button>
            </div>
          </div>
        ) : null}

        {stage.name === "running" ? (
          <div className="mt-3">
            <p className="text-body-sm" aria-live="polite">
              Importing {Math.min(stage.done + 1, stage.total)} of {stage.total}…
            </p>
            <progress className="mt-2 h-2 w-full" max={stage.total} value={stage.done}>
              {stage.done} of {stage.total}
            </progress>
            <p className="mt-2 mb-3 text-caption text-muted">
              Keep this page open until it is done.
            </p>
            <Button size="sm" onClick={() => cancel.current?.abort()}>
              Stop after this post
            </Button>
          </div>
        ) : null}

        {stage.name === "done" ? (
          <Done stage={stage} onAgain={() => setStage({ name: "empty" })} />
        ) : null}
      </Card>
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
      <p className="flex items-start gap-1.5 text-body-sm">
        <CheckCircle2 size={14} aria-hidden className="mt-0.5 shrink-0" />
        {outcomeSummary(stage.outcomes)}
      </p>
      {stage.stopped === "cancelled" ? (
        <p className="mt-1 text-caption text-muted">
          You stopped it after {stage.outcomes.length} of {stage.total}. Choose the file again to
          carry on. Posts that are already in are not added twice.
        </p>
      ) : null}
      {stage.stopped === "failures" ? (
        <p role="alert" className="mt-1 text-body-sm text-danger-ink">
          It stopped after several posts in a row failed. Fix the problem below, then choose the
          file again. Posts that are already in are not added twice.
        </p>
      ) : null}
      {note ? <p className="mt-1 text-caption text-muted">{note}</p> : null}
      {failed.length > 0 ? (
        <ul className="mt-2 list-disc pl-5 text-caption text-danger-ink">
          {failed.map((item) => (
            <li key={item.sourceId}>
              {item.title}: {item.message}
            </li>
          ))}
        </ul>
      ) : null}
      <div className="mt-3 flex gap-2">
        <Link to="/posts" className={buttonClass({ kind: "primary", size: "sm" })}>
          Open your posts
        </Link>
        <Button size="sm" onClick={onAgain}>
          Import another file
        </Button>
      </div>
    </div>
  );
}
