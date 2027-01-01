import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ArrowDown, Check, CircleCheck, OctagonX, Sparkles, TriangleAlert, X } from "lucide-react";
import { type RefObject, useEffect, useRef, useState } from "react";
import { defaultScheduleValue, readScheduleValue } from "../lib/editor";
import { issuesApi } from "../lib/issues";
import {
  type CheckState,
  canPublish,
  type EmailFields,
  type PublishPlan,
  type PublishResult,
  publishButtonLabel,
  publishChecks,
  runPublish,
} from "../lib/publish-drawer";
import { ApiProblem } from "../lib/settings-api";
import { subscribersApi } from "../lib/subscribers";
import { chosenTopicId, defaultNote, topicState, topicsApi } from "../lib/topics";
import { publishWarning } from "./agent-text-note";

const BUTTON =
  "flex h-8 items-center rounded-md border border-control bg-raised px-3 text-[13px] font-medium text-ink hover:bg-hover disabled:opacity-50";
const MAIN =
  "flex h-9 items-center justify-center rounded-md bg-accent px-4 text-[13px] font-medium text-on-accent hover:bg-accent-hover disabled:opacity-50";
const FIELD =
  "h-8 w-full rounded-md border border-control bg-raised px-2 text-[13px] text-ink disabled:opacity-50";
const FOCUSABLE =
  'button:not([disabled]), input:not([disabled]), select:not([disabled]), [href], [tabindex]:not([tabindex="-1"])';

function problemText(error: unknown): string {
  return error instanceof ApiProblem
    ? error.message
    : "Something went wrong. Reload the page and try again.";
}

const CHECK_LOOK: Record<CheckState, { word: string; className: string }> = {
  ok: { word: "Ready", className: "text-success-ink" },
  warn: { word: "Advice", className: "text-muted" },
  block: { word: "Fix first", className: "text-danger-ink" },
};

function CheckIcon({ state }: { state: CheckState }) {
  if (state === "ok") return <CircleCheck size={14} className="mt-px shrink-0" aria-hidden />;
  if (state === "warn") return <TriangleAlert size={14} className="mt-px shrink-0" aria-hidden />;
  return <OctagonX size={14} className="mt-px shrink-0" aria-hidden />;
}

/**
 * The drawer that opens when a writer presses Publish or Schedule (docs/SCREENS.md, screen 8). It
 * asks where the post goes, who gets the email, and when, shows the checks, and ends in one button
 * that names what will happen. The writer is the one who presses it: nothing here runs by itself.
 */
export function PublishDrawer({
  post,
  title,
  hasText,
  initialWhen,
  open,
  onClose,
  returnFocus,
  save,
  onDone,
  agentBlocks,
  onShowAgent,
  onAcceptAgent,
}: {
  post: { id: string; emailSubject: string; emailPreview: string };
  /** The title as typed. */
  title: string;
  hasText: boolean;
  initialWhen: "now" | "later";
  open: boolean;
  onClose: () => void;
  /** The button that opened the drawer. It gets the focus back on close. */
  returnFocus: RefObject<HTMLElement | null>;
  /** Saves the text. A sentence when it could not be saved: then nothing is published. */
  save: () => Promise<string | null>;
  onDone: (result: PublishResult, fields: EmailFields) => void;
  /** How many parts of the post still hold words an agent wrote (D-128). Advice, never a block. */
  agentBlocks: number;
  /** Closes the drawer and selects the first such part, so the writer can read it. */
  onShowAgent: () => void;
  onAcceptAgent: () => void;
}) {
  const [where, setWhere] = useState<"site" | "both">("site");
  const [when, setWhen] = useState<"now" | "later">(initialWhen);
  const [time, setTime] = useState("");
  const [fields, setFields] = useState<EmailFields>({
    subject: post.emailSubject,
    preview: post.emailPreview,
  });
  const [pickedTopic, setPickedTopic] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [done, setDone] = useState<PublishResult | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);

  // Each time the drawer opens it starts fresh from the post as it is now.
  useEffect(() => {
    if (!open) return;
    setWhere("site");
    setWhen(initialWhen);
    setTime(defaultScheduleValue());
    setFields({ subject: post.emailSubject, preview: post.emailPreview });
    setProblem(null);
    setDone(null);
  }, [open, initialWhen, post.emailSubject, post.emailPreview]);

  useEffect(() => {
    if (open) closeButton.current?.focus();
    else if (wasOpen.current) returnFocus.current?.focus();
    wasOpen.current = open;
  }, [open, returnFocus]);

  useEffect(() => {
    if (!open) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key !== "Tab" || !panel.current) return;
      const found = Array.from(panel.current.querySelectorAll<HTMLElement>(FOCUSABLE));
      const first = found[0];
      const last = found[found.length - 1];
      if (!first || !last) return;
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  // A person who cannot see readers cannot send email either: they get the site choice only.
  const counts = useQuery({
    queryKey: ["subscribers", "count"],
    queryFn: subscribersApi.count,
    enabled: open,
    staleTime: 30_000,
    retry: false,
  });
  const already = useQuery({
    queryKey: ["issues", "post", post.id],
    queryFn: () => issuesApi.forPost(post.id),
    enabled: open,
    retry: false,
  });
  const canEmail = counts.isSuccess && already.isSuccess && already.data === null;
  const email = canEmail && where === "both" && when === "now";

  const topics = useQuery({
    queryKey: ["topics"],
    queryFn: topicsApi.list,
    enabled: open && email,
    staleTime: 60_000,
  });
  const sender = useQuery({
    queryKey: ["issues", "sender-check"],
    queryFn: issuesApi.senderCheck,
    enabled: open && email,
    staleTime: 60_000,
    retry: false,
  });

  if (!open) return null;

  const readers = counts.data?.byStatus.confirmed ?? 0;
  const topic = topics.isSuccess ? topicState(topics.data, pickedTopic) : null;
  const topicId = topic ? chosenTopicId(topic) : null;
  const choice = when === "later" ? readScheduleValue(time) : null;
  const checks = publishChecks({
    title,
    hasText,
    email,
    subject: fields.subject,
    readers,
    topicChosen: topicId !== null,
    sender: sender.data ?? null,
  });
  const ready = canPublish(checks) && (choice === null || choice.ok);

  async function submit() {
    let plan: PublishPlan;
    if (when === "later") {
      if (!choice?.ok) {
        setProblem(choice && !choice.ok ? choice.message : "Choose a time first.");
        return;
      }
      plan = { when: "later", scheduledAt: choice.iso };
    } else {
      plan = { when: "now", email: email && topicId ? { topicId } : null };
    }
    setBusy(true);
    setProblem(null);
    try {
      // A post that could not be saved is never published.
      const unsaved = await save();
      if (unsaved) {
        setProblem(unsaved);
        return;
      }
      const result = await runPublish(post.id, plan, fields, {
        subject: post.emailSubject,
        preview: post.emailPreview,
      });
      onDone(result, fields);
      if (result.emailProblem) setDone(result);
      else onClose();
    } catch (error) {
      setProblem(problemText(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div aria-hidden className="fixed inset-0 z-30 bg-black/20" onClick={onClose} />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby="publish-drawer-title"
        className="fixed top-0 right-0 z-40 flex h-full w-full max-w-sm flex-col overflow-y-auto border-l border-subtle bg-raised shadow-lg"
      >
        <div className="flex items-center gap-2 border-b border-subtle px-5 py-3">
          <h2 id="publish-drawer-title" className="flex-1 text-base font-semibold text-ink">
            Publish this post
          </h2>
          <button
            ref={closeButton}
            type="button"
            aria-label="Close publish panel"
            onClick={onClose}
            className="flex size-8 items-center justify-center rounded-md text-muted hover:bg-hover hover:text-ink"
          >
            <X size={16} aria-hidden />
          </button>
        </div>

        {done ? (
          <div className="flex flex-col gap-3 px-5 py-4 text-[13px]">
            <p className="flex items-center gap-1.5 text-success-ink">
              <CircleCheck size={14} aria-hidden />
              The post is live on your site.
            </p>
            <p role="alert" className="flex items-start gap-1.5 text-danger-ink">
              <OctagonX size={14} className="mt-px shrink-0" aria-hidden />
              <span>
                The email was not queued. {done.emailProblem} When that is fixed, use "Email to
                readers" on the post.
              </span>
            </p>
            <button type="button" onClick={onClose} className={`${BUTTON} self-start`}>
              Close
            </button>
          </div>
        ) : (
          <form
            className="flex flex-col gap-5 px-5 py-4 text-[13px]"
            onSubmit={(event) => {
              event.preventDefault();
              void submit();
            }}
          >
            <fieldset className="flex flex-col gap-2 border-0 p-0">
              <legend className="mb-1 font-medium text-ink">Where does it go?</legend>
              <label className="flex items-start gap-2">
                <input
                  type="radio"
                  name="where"
                  checked={where === "site"}
                  onChange={() => setWhere("site")}
                  className="mt-0.5"
                />
                <span>
                  Site only
                  <span className="block text-xs text-muted">Readers find it on your site.</span>
                </span>
              </label>
              <label className="flex items-start gap-2">
                <input
                  type="radio"
                  name="where"
                  checked={where === "both" && when === "now"}
                  disabled={!canEmail || when === "later"}
                  onChange={() => setWhere("both")}
                  className="mt-0.5"
                />
                <span>
                  Site and email
                  <span className="block text-xs text-muted">
                    {already.isSuccess && already.data
                      ? "This post was already emailed. A post is emailed once."
                      : counts.isError
                        ? "Only an owner or an editor can email readers."
                        : when === "later"
                          ? "An email needs a live post. Publish now, or email it after it goes live."
                          : "Readers also get it in their inbox."}
                  </span>
                </span>
              </label>
            </fieldset>

            {canEmail && where === "both" && when === "now" ? (
              <div className="flex flex-col gap-3">
                <p className="font-medium text-ink">Who gets the email?</p>
                {topics.isPending ? <p className="text-xs text-muted">Loading topics…</p> : null}
                {topics.isError ? (
                  <p role="alert" className="text-xs text-danger-ink">
                    {problemText(topics.error)}
                  </p>
                ) : null}
                {topic?.kind === "none" ? (
                  <p className="text-xs text-muted">
                    There is no topic yet.{" "}
                    <Link to="/settings/email" className="underline">
                      Add one in email settings
                    </Link>
                    .
                  </p>
                ) : null}
                {topic?.kind === "one" ? (
                  <p className="text-xs text-muted">
                    <span className="font-medium text-ink">{topic.topic.name}</span>.{" "}
                    {defaultNote(topic.topic)}
                  </p>
                ) : null}
                {topic?.kind === "choose" ? (
                  <label className="flex flex-col gap-1">
                    <span className="text-xs text-muted">Topic</span>
                    <select
                      value={topic.picked}
                      onChange={(event) => setPickedTopic(event.target.value)}
                      className={FIELD}
                    >
                      <option value="">Choose a topic</option>
                      {topic.topics.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.name}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : null}
                <label className="flex flex-col gap-1">
                  <span className="text-xs text-muted">Subject line</span>
                  <input
                    type="text"
                    maxLength={150}
                    value={fields.subject}
                    placeholder={title.trim() || "The title of the post"}
                    onChange={(event) => setFields({ ...fields, subject: event.target.value })}
                    className={FIELD}
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-xs text-muted">Preview text</span>
                  <input
                    type="text"
                    maxLength={200}
                    value={fields.preview}
                    placeholder="The first words of the post"
                    onChange={(event) => setFields({ ...fields, preview: event.target.value })}
                    className={FIELD}
                  />
                </label>
              </div>
            ) : null}

            <fieldset className="flex flex-col gap-2 border-0 p-0">
              <legend className="mb-1 font-medium text-ink">When?</legend>
              <label className="flex items-center gap-2">
                <input
                  type="radio"
                  name="when"
                  checked={when === "now"}
                  onChange={() => setWhen("now")}
                />
                Now
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="radio"
                  name="when"
                  checked={when === "later"}
                  onChange={() => setWhen("later")}
                />
                At a set time
              </label>
              {when === "later" ? (
                <input
                  type="datetime-local"
                  aria-label="Publish at"
                  value={time}
                  onChange={(event) => setTime(event.target.value)}
                  className={FIELD}
                />
              ) : null}
            </fieldset>

            {agentBlocks > 0 ? (
              <div
                role="status"
                className="flex flex-col gap-2 rounded-md border border-agent-solid bg-agent-tint px-3 py-2 text-xs text-ink"
              >
                <p className="flex items-start gap-1.5">
                  <Sparkles size={12} aria-hidden className="mt-0.5 shrink-0 text-agent-solid" />
                  <span>
                    <span className="font-medium text-agent-ink">Agent</span>{" "}
                    {publishWarning(agentBlocks)}
                  </span>
                </p>
                <span className="flex gap-2">
                  <button type="button" onClick={onShowAgent} className={BUTTON}>
                    <ArrowDown size={12} aria-hidden className="mr-1" />
                    {agentBlocks === 1 ? "Show it" : "Show the first one"}
                  </button>
                  <button type="button" onClick={onAcceptAgent} className={BUTTON}>
                    <Check size={12} aria-hidden className="mr-1" />
                    Accept agent text
                  </button>
                </span>
              </div>
            ) : null}

            <div>
              <p className="mb-1 font-medium text-ink">Checks</p>
              <ul className="flex flex-col gap-1.5">
                {checks.map((check) => (
                  <li
                    key={check.id}
                    className={`flex items-start gap-1.5 text-xs ${CHECK_LOOK[check.state].className}`}
                  >
                    <CheckIcon state={check.state} />
                    <span>
                      <span className="font-medium">{CHECK_LOOK[check.state].word}.</span>{" "}
                      {check.label}
                    </span>
                  </li>
                ))}
              </ul>
            </div>

            {problem ? (
              <p role="alert" className="text-xs text-danger-ink">
                {problem}
              </p>
            ) : null}

            <button type="submit" disabled={busy || !ready} className={MAIN}>
              {busy
                ? "Working…"
                : publishButtonLabel({
                    when,
                    email,
                    readers,
                    time: choice?.ok ? choice.label : null,
                  })}
            </button>
          </form>
        )}
      </div>
    </>
  );
}
