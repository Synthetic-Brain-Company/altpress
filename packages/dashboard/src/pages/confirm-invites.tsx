import { Button, Card, CardHeader, InlineError } from "@altpress/ui";
import { AlertTriangle, CheckCircle2, Loader2, Mail } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import {
  type InviteKind,
  type InviteStatus,
  inviteSummary,
  invitesApi,
} from "../lib/confirm-invites";
import { ApiProblem } from "../lib/settings-api";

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
    <section aria-labelledby="confirm-invites-title">
      <Card>
        <CardHeader id="confirm-invites-title" as="h2" title="Send confirmation emails" />
        <p className="text-body-sm text-muted">
          People you imported are waiting to confirm. This sends each of them one email with a link.
          They join your newsletter only if they open it. Nobody who unsubscribed is emailed, and
          people who already have a working link are skipped. The emails go out in the background,
          so you can close this page. They cannot be taken back.
        </p>

        {stage.name === "loading" ? (
          <p className="mt-3 text-body-sm text-muted">Checking who is waiting…</p>
        ) : null}

        {stage.name === "error" ? (
          <div className="mt-3">
            <InlineError>{stage.message}</InlineError>
          </div>
        ) : null}

        {stage.name === "ready" ? (
          <Ready status={stage.status} message={stage.message} start={start} />
        ) : null}
      </Card>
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
        <p className="flex items-start gap-1.5 text-body-sm">
          <Loader2 size={14} aria-hidden className="mt-0.5 shrink-0 animate-spin" />
          {status.run.kind === "reminder"
            ? `Sending the reminder in the background. ${people(status.reminders)} can still get it, ${people(status.live)} with a working link.`
            : `Sending in the background. ${people(status.waiting)} still waiting, ${people(status.live)} with an email and a link.`}
        </p>
        <p className="mt-1 text-caption text-muted">
          You can leave this page. Come back to see how it went.
        </p>
      </div>
    );
  }
  return (
    <div className="mt-3" aria-live="polite">
      {status.waiting === 0 ? (
        <p className="text-body-sm">Nobody from an import is waiting for an email.</p>
      ) : (
        <Button kind="primary" size="sm" icon={Mail} onClick={() => void start("invite")}>
          Send confirmation to {people(status.waiting)}
        </Button>
      )}
      {status.reminders > 0 ? (
        <div className="mt-4">
          <p className="text-body-sm text-muted">
            {people(status.reminders)} got the email and did not click, and their link has ended.
            They can get one reminder with a new link, and no more. Nobody gets a second one.
          </p>
          <div className="mt-3">
            <Button size="sm" icon={Mail} onClick={() => void start("reminder")}>
              Send one reminder to {people(status.reminders)}
            </Button>
          </div>
        </div>
      ) : null}
      {message ? (
        <div className="mt-2">
          <InlineError>{message}</InlineError>
        </div>
      ) : null}
      {last ? (
        <p className="mt-3 flex items-start gap-1.5 text-caption text-muted">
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
