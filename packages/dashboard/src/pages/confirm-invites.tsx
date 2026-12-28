import { AlertTriangle, CheckCircle2, Loader2, Mail } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import {
  type InviteKind,
  type InviteStatus,
  inviteSummary,
  invitesApi,
} from "../lib/confirm-invites";
import { ApiProblem } from "../lib/settings-api";

const PLAIN_BUTTON =
  "inline-flex h-8 items-center gap-1.5 rounded-md border border-subtle px-3 text-[13px] hover:bg-hover";
const MAIN_BUTTON =
  "inline-flex h-8 items-center gap-1.5 rounded-md bg-accent px-3 text-[13px] font-medium text-on-accent hover:bg-accent-hover disabled:opacity-50";

/** How often the page asks the site how the sending is going, while it runs. */
const POLL_MS = 4000;

type Stage =
  | { name: "loading" }
  | { name: "error"; message: string }
  | { name: "ready"; status: InviteStatus; message: string | null };

const number = (n: number) => n.toLocaleString("en-GB");
const people = (n: number) => `${number(n)} ${n === 1 ? "person" : "people"}`;

/**
 * Sends the confirm email to people who were imported and are waiting. The button says how many
 * people it goes to, and nothing is sent until the owner presses it. The site then sends in the
 * background (D-105), so the page can be closed. The page asks for progress while it is open.
 */
export function ConfirmInvites() {
  const [stage, setStage] = useState<Stage>({ name: "loading" });

  const load = useCallback((message: string | null = null) => {
    return invitesApi.status().then(
      (status) => setStage({ name: "ready", status, message }),
      () =>
        setStage({
          name: "error",
          message: "We could not check who is waiting. Reload the page and try again.",
        }),
    );
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const running = stage.name === "ready" && stage.status.run.state === "running";
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => void load(), POLL_MS);
    return () => clearInterval(timer);
  }, [running, load]);

  async function start(kind: InviteKind) {
    try {
      const answer = await invitesApi.start(kind);
      await load(
        answer.started || answer.running
          ? null
          : kind === "reminder"
            ? "Nobody can get a reminder now."
            : "Nobody is waiting for an email.",
      );
    } catch (error) {
      await load(error instanceof ApiProblem ? error.message : "Something went wrong. Try again.");
    }
  }

  return (
    <section aria-labelledby="confirm-invites-title" className="mt-8 max-w-xl">
      <h2 id="confirm-invites-title" className="text-base font-semibold">
        Send confirmation emails
      </h2>
      <p className="mt-1 text-[13px] text-muted">
        People you imported are waiting to confirm. This sends each of them one email with a link.
        They join your newsletter only if they open it. Nobody who unsubscribed is emailed, and
        people who already have a working link are skipped. The emails go out in the background, so
        you can close this page. They cannot be taken back.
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
        <Ready status={stage.status} message={stage.message} start={start} />
      ) : null}
    </section>
  );
}

function Ready({
  status,
  message,
  start,
}: {
  status: InviteStatus;
  message: string | null;
  start: (kind: InviteKind) => Promise<void>;
}) {
  const last = status.run.last;
  if (status.run.state === "running") {
    return (
      <div className="mt-3" aria-live="polite">
        <p className="flex items-start gap-1.5 text-[13px]">
          <Loader2 size={14} aria-hidden className="mt-0.5 shrink-0 animate-spin" />
          {status.run.kind === "reminder"
            ? `Sending the reminder in the background. ${people(status.reminders)} can still get it, ${people(status.live)} with a working link.`
            : `Sending in the background. ${people(status.waiting)} still waiting, ${people(status.live)} with an email and a link.`}
        </p>
        <p className="mt-1 text-xs text-muted">
          You can leave this page. Come back to see how it went.
        </p>
      </div>
    );
  }
  return (
    <div className="mt-3" aria-live="polite">
      {status.waiting === 0 ? (
        <p className="text-[13px]">Nobody from an import is waiting for an email.</p>
      ) : (
        <button type="button" className={MAIN_BUTTON} onClick={() => void start("invite")}>
          <Mail size={14} aria-hidden />
          Send confirmation to {people(status.waiting)}
        </button>
      )}
      {status.reminders > 0 ? (
        <div className="mt-4">
          <p className="text-[13px] text-muted">
            {people(status.reminders)} got the email and did not click, and their link has ended.
            They can get one reminder with a new link, and no more. Nobody gets a second one.
          </p>
          <button
            type="button"
            className={`${PLAIN_BUTTON} mt-2`}
            onClick={() => void start("reminder")}
          >
            <Mail size={14} aria-hidden />
            Send one reminder to {people(status.reminders)}
          </button>
        </div>
      ) : null}
      {message ? (
        <p role="alert" className="mt-2 flex items-start gap-1.5 text-[13px] text-danger-ink">
          <AlertTriangle size={14} aria-hidden className="mt-0.5 shrink-0" />
          {message}
        </p>
      ) : null}
      {last ? (
        <p className="mt-3 flex items-start gap-1.5 text-xs text-muted">
          {last.problem ? (
            <AlertTriangle size={14} aria-hidden className="mt-0.5 shrink-0" />
          ) : (
            <CheckCircle2 size={14} aria-hidden className="mt-0.5 shrink-0" />
          )}
          <span>
            Last run, {last.kind === "reminder" ? "reminder" : "first email"}:{" "}
            {inviteSummary({ sent: last.sent, waiting: 0, message: null, stopped: "none" })}
            {last.failed > 0 ? ` ${people(last.failed)} could not be sent.` : ""}
            {last.problem
              ? ` ${last.problem} Press the button to carry on. Nobody gets two emails.`
              : ""}
          </span>
        </p>
      ) : null}
    </div>
  );
}
