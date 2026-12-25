import { AlertTriangle, CheckCircle2, Mail } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { type InviteOutcome, inviteSummary, invitesApi, sendInvites } from "../lib/confirm-invites";

const MAIN_BUTTON =
  "inline-flex h-8 items-center gap-1.5 rounded-md bg-accent px-3 text-[13px] font-medium text-on-accent hover:bg-accent-hover disabled:opacity-50";
const PLAIN_BUTTON =
  "inline-flex h-8 items-center gap-1.5 rounded-md border border-subtle px-3 text-[13px] hover:bg-hover";

type Stage =
  | { name: "loading" }
  | { name: "error"; message: string }
  | { name: "ready"; waiting: number }
  | { name: "running"; sent: number; total: number }
  | { name: "done"; outcome: InviteOutcome };

const number = (n: number) => n.toLocaleString("en-GB");

/**
 * Sends the confirm email to people who were imported and are waiting. The button says how many
 * people it goes to. Nothing is sent until the owner presses it (D-103).
 */
export function ConfirmInvites() {
  const [stage, setStage] = useState<Stage>({ name: "loading" });
  const cancel = useRef<AbortController | null>(null);

  function load() {
    setStage({ name: "loading" });
    invitesApi.waiting().then(
      (waiting) => setStage({ name: "ready", waiting }),
      () =>
        setStage({
          name: "error",
          message: "We could not check who is waiting. Reload the page and try again.",
        }),
    );
  }
  useEffect(load, []);

  async function start(total: number) {
    const control = new AbortController();
    cancel.current = control;
    setStage({ name: "running", sent: 0, total });
    const outcome = await sendInvites(
      invitesApi.send,
      (sent) => setStage({ name: "running", sent, total }),
      control.signal,
    );
    setStage({ name: "done", outcome });
  }

  return (
    <section aria-labelledby="confirm-invites-title" className="mt-8 max-w-xl">
      <h2 id="confirm-invites-title" className="text-base font-semibold">
        Send confirmation emails
      </h2>
      <p className="mt-1 text-[13px] text-muted">
        People you imported are waiting to confirm. This sends each of them one email with a link.
        They join your newsletter only if they open it. Nobody who unsubscribed is emailed, and
        people who already have a working link are skipped. Emails go out now and cannot be taken
        back.
      </p>

      {stage.name === "loading" ? (
        <p className="mt-3 text-[13px] text-muted">Checking who is waiting…</p>
      ) : null}

      {stage.name === "error" ? (
        <p role="alert" className="mt-3 flex items-start gap-1.5 text-[13px] text-danger-ink">
          <AlertTriangle size={14} aria-hidden className="mt-0.5 shrink-0" />
          {stage.message}
        </p>
      ) : null}

      {stage.name === "ready" ? (
        stage.waiting === 0 ? (
          <p className="mt-3 text-[13px]">Nobody from an import is waiting for an email.</p>
        ) : (
          <div className="mt-3">
            <button type="button" className={MAIN_BUTTON} onClick={() => void start(stage.waiting)}>
              <Mail size={14} aria-hidden />
              Send confirmation to {number(stage.waiting)}{" "}
              {stage.waiting === 1 ? "person" : "people"}
            </button>
          </div>
        )
      ) : null}

      {stage.name === "running" ? (
        <div className="mt-3">
          <p className="text-[13px]" aria-live="polite">
            Sent {number(stage.sent)} of {number(stage.total)}…
          </p>
          <progress className="mt-2 h-2 w-full" max={stage.total} value={stage.sent}>
            {stage.sent} of {stage.total}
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
            {inviteSummary(stage.outcome)}
          </p>
          {stage.outcome.stopped === "cancelled" ? (
            <p className="mt-1 text-xs text-muted">
              You stopped it early. Press the button again to carry on. Nobody gets two emails.
            </p>
          ) : null}
          {stage.outcome.stopped === "problem" ? (
            <p role="alert" className="mt-1 text-[13px] text-danger-ink">
              {stage.outcome.message} Press the button again to carry on. Nobody gets two emails.
            </p>
          ) : null}
          <div className="mt-3">
            <button type="button" className={PLAIN_BUTTON} onClick={load}>
              Check again
            </button>
          </div>
        </div>
      ) : null}
    </section>
  );
}
