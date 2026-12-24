import { listSubstackSubscribers, type SubstackSubscribers } from "@altpress/importers";
import { Link } from "@tanstack/react-router";
import { AlertTriangle, CheckCircle2, Upload } from "lucide-react";
import { useRef, useState } from "react";
import {
  importPeople,
  type PeopleOutcome,
  peopleApi,
  peopleSummary,
} from "../lib/substack-subscribers";

const MAIN_BUTTON =
  "inline-flex h-8 items-center gap-1.5 rounded-md bg-accent px-3 text-[13px] font-medium text-on-accent hover:bg-accent-hover disabled:opacity-50";
const PLAIN_BUTTON =
  "inline-flex h-8 items-center gap-1.5 rounded-md border border-subtle px-3 text-[13px] hover:bg-hover";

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
    <section aria-labelledby="substack-people-title" className="mt-8 max-w-xl">
      <h2 id="substack-people-title" className="text-base font-semibold">
        Import Substack subscribers
      </h2>
      <p className="mt-1 text-[13px] text-muted">
        People come in as "waiting to confirm". Nobody is emailed, and nobody is sent to Resend. A
        person joins your newsletter only after they confirm, for example by signing up on your
        site. People who are already on your list are not changed, and anyone who unsubscribed is
        never added back. Paid plans are not moved.
      </p>

      {stage.name === "empty" || stage.name === "error" ? (
        <div className="mt-3">
          <input
            type="file"
            accept=".zip,application/zip"
            className="sr-only"
            id="substack-people-file"
            onChange={(event) => {
              void choose(event.target.files?.[0]);
              event.target.value = "";
            }}
          />
          <label htmlFor="substack-people-file" className={`${PLAIN_BUTTON} cursor-pointer`}>
            <Upload size={14} aria-hidden />
            Choose your Substack zip file
          </label>
          <p className="mt-2 text-xs text-muted">
            Use the same zip as for the posts. The file stays on your computer. Only the email
            addresses and join dates are sent to your site.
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
            {stage.found.people.length === 0
              ? `${stage.file} has no email addresses to import.`
              : `Found ${number(stage.found.people.length)} ${stage.found.people.length === 1 ? "person" : "people"} in ${stage.file}.`}
          </p>
          {stage.found.invalid + stage.found.repeated > 0 ? (
            <p className="mt-1 text-xs text-muted">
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
              <button type="button" className={MAIN_BUTTON} onClick={() => void start(stage.found)}>
                Add {number(stage.found.people.length)}{" "}
                {stage.found.people.length === 1 ? "person" : "people"} as waiting to confirm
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
            Adding {number(stage.done)} of {number(stage.total)}…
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
            Stop after this part
          </button>
        </div>
      ) : null}

      {stage.name === "done" ? (
        <div className="mt-3" aria-live="polite">
          <p className="flex items-start gap-1.5 text-[13px]">
            <CheckCircle2 size={14} aria-hidden className="mt-0.5 shrink-0" />
            {peopleSummary(stage.outcome)}
          </p>
          {stage.outcome.stopped === "cancelled" ? (
            <p className="mt-1 text-xs text-muted">
              You stopped it early. Choose the file again to carry on. People who are already in are
              not added twice.
            </p>
          ) : null}
          {stage.outcome.stopped === "failures" || stage.outcome.failed > 0 ? (
            <p role="alert" className="mt-1 text-[13px] text-danger-ink">
              {stage.outcome.message ?? "Some people could not be sent."} Choose the file again to
              try the rest. People who are already in are not added twice.
            </p>
          ) : null}
          <div className="mt-3 flex gap-2">
            <Link to="/subscribers" className={MAIN_BUTTON}>
              Open subscribers
            </Link>
            <button
              type="button"
              className={PLAIN_BUTTON}
              onClick={() => setStage({ name: "empty" })}
            >
              Import another file
            </button>
          </div>
        </div>
      ) : null}
    </section>
  );
}
