import { listSubstackSubscribers, type SubstackSubscribers } from "@altpress/importers";
import { Button, buttonClass, Card, CardHeader, FileButton, InlineError } from "@altpress/ui";
import { Link } from "@tanstack/react-router";
import { CheckCircle2 } from "lucide-react";
import { useRef, useState } from "react";
import {
  importPeople,
  type PeopleOutcome,
  peopleApi,
  peopleSummary,
} from "../lib/substack-subscribers";

type Stage =
  | { name: "empty" }
  | { name: "reading" }
  | { name: "ready"; found: SubstackSubscribers; file: string }
  | { name: "running"; total: number; done: number }
  | { name: "done"; outcome: PeopleOutcome; total: number }
  | { name: "error"; message: string };

const number = (n: number) => n.toLocaleString("en-GB");

/** Import the Substack email list: people come in as "waiting to confirm". Nobody is emailed. */
export function SubstackSubscribersImport() {
  const [stage, setStage] = useState<Stage>({ name: "empty" });
  const cancel = useRef<AbortController | null>(null);

  async function choose(file: File | undefined) {
    if (!file) return;
    setStage({ name: "reading" });
    try {
      const found = await listSubstackSubscribers(file);
      setStage(
        found
          ? { name: "ready", found, file: file.name }
          : {
              name: "error",
              message: "This zip has no email list. Export again from Substack and keep the list.",
            },
      );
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

  async function start(found: SubstackSubscribers) {
    const control = new AbortController();
    cancel.current = control;
    const total = found.people.length;
    setStage({ name: "running", total, done: 0 });
    const outcome = await importPeople(
      found.people,
      peopleApi.send,
      (done) => setStage({ name: "running", total, done }),
      control.signal,
    );
    setStage({ name: "done", outcome, total });
  }

  return (
    <section aria-labelledby="substack-people-title">
      <Card>
        <CardHeader id="substack-people-title" as="h2" title="Import Substack subscribers" />
        <p className="text-body-sm text-muted">
          People come in as "waiting to confirm". Nobody is emailed, and nobody is sent to Resend. A
          person joins your newsletter only after they confirm, for example by signing up on your
          site. People who are already on your list are not changed, and anyone who unsubscribed is
          never added back. Paid plans are not moved.
        </p>

        {stage.name === "empty" || stage.name === "error" ? (
          <div className="mt-3">
            <FileButton
              id="substack-people-file"
              accept=".zip,application/zip"
              onFile={(file) => void choose(file)}
            >
              Choose your Substack zip file
            </FileButton>
            <p className="mt-2 text-caption text-muted">
              Use the same zip as for the posts. The file stays on your computer. Only the email
              addresses and join dates are sent to your site.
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
              {stage.found.people.length === 0
                ? `${stage.file} has no email addresses to import.`
                : `Found ${number(stage.found.people.length)} ${stage.found.people.length === 1 ? "person" : "people"} in ${stage.file}.`}
            </p>
            {stage.found.invalid + stage.found.repeated > 0 ? (
              <p className="mt-1 text-caption text-muted">
                {stage.found.invalid > 0
                  ? `${number(stage.found.invalid)} ${stage.found.invalid === 1 ? "row is" : "rows are"} not an email address. `
                  : ""}
                {stage.found.repeated > 0
                  ? `${number(stage.found.repeated)} ${stage.found.repeated === 1 ? "address repeats" : "addresses repeat"}. `
                  : ""}
                They are skipped.
              </p>
            ) : null}
            <div className="mt-3 flex gap-2">
              {stage.found.people.length > 0 ? (
                <Button kind="primary" size="sm" onClick={() => void start(stage.found)}>
                  Add {number(stage.found.people.length)}{" "}
                  {stage.found.people.length === 1 ? "person" : "people"} as waiting to confirm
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
              Adding {number(stage.done)} of {number(stage.total)}…
            </p>
            <progress className="mt-2 h-2 w-full" max={stage.total} value={stage.done}>
              {stage.done} of {stage.total}
            </progress>
            <p className="mt-2 mb-3 text-caption text-muted">
              Keep this page open until it is done.
            </p>
            <Button size="sm" onClick={() => cancel.current?.abort()}>
              Stop after this part
            </Button>
          </div>
        ) : null}

        {stage.name === "done" ? (
          <div className="mt-3" aria-live="polite">
            <p className="flex items-start gap-1.5 text-body-sm">
              <CheckCircle2 size={14} aria-hidden className="mt-0.5 shrink-0" />
              {peopleSummary(stage.outcome)}
            </p>
            {stage.outcome.stopped === "cancelled" ? (
              <p className="mt-1 text-caption text-muted">
                You stopped it early. Choose the file again to carry on. People who are already in
                are not added twice.
              </p>
            ) : null}
            {stage.outcome.stopped === "failures" || stage.outcome.failed > 0 ? (
              <p role="alert" className="mt-1 text-body-sm text-danger-ink">
                {stage.outcome.message ?? "Some people could not be sent."} Choose the file again to
                try the rest. People who are already in are not added twice.
              </p>
            ) : null}
            <div className="mt-3 flex gap-2">
              <Link to="/subscribers" className={buttonClass({ kind: "primary", size: "sm" })}>
                Open subscribers
              </Link>
              <Button size="sm" onClick={() => setStage({ name: "empty" })}>
                Import another file
              </Button>
            </div>
          </div>
        ) : null}
      </Card>
    </section>
  );
}
