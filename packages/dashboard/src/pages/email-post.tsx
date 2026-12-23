import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { CircleCheck, Mail, TriangleAlert } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { defaultScheduleValue, readScheduleValue } from "../lib/editor";
import {
  emailedNote,
  issueStatusView,
  issuesApi,
  readersLabel,
  sendButtonLabel,
  TEST_SENT_NOTE,
} from "../lib/issues";
import { ApiProblem } from "../lib/settings-api";
import { subscribersApi } from "../lib/subscribers";
import { chosenTopicId, defaultNote, topicState, topicsApi } from "../lib/topics";

const BUTTON =
  "flex h-8 items-center rounded-md border border-control bg-raised px-3 text-[13px] font-medium text-ink hover:bg-hover disabled:opacity-50";

function problemText(error: unknown): string {
  return error instanceof ApiProblem
    ? error.message
    : "Something went wrong. Reload the page and try again.";
}

/**
 * The email button of a live post, with its panel. A post is emailed once, so a post that was
 * already emailed shows where its email stands instead. The panel names the action and the count
 * ("Send to 4,210 readers"). It shows nothing to a person who cannot send.
 */
export function EmailPost({ postId }: { postId: string }) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [later, setLater] = useState(false);
  const [when, setWhen] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [testNote, setTestNote] = useState<string | null>(null);
  const [pickedTopic, setPickedTopic] = useState("");
  const first = useRef<HTMLInputElement>(null);

  const issue = useQuery({
    queryKey: ["issues", "post", postId],
    queryFn: () => issuesApi.forPost(postId),
    // A send takes a short while. Look again until it is over.
    refetchInterval: (query) => {
      const status = query.state.data?.status;
      return status === "queued" || status === "sending" ? 10_000 : false;
    },
  });
  const counts = useQuery({ queryKey: ["subscribers", "count"], queryFn: subscribersApi.count });
  const send = useMutation({
    mutationFn: (input: { scheduledAt?: string; topicId: string }) =>
      issuesApi.send(postId, input.scheduledAt, input.topicId),
    onSuccess: (item) => {
      queryClient.setQueryData(["issues", "post", postId], item);
      void queryClient.invalidateQueries({ queryKey: ["issues"] });
      setOpen(false);
    },
    onError: (error) => setProblem(problemText(error)),
  });

  // Asked only when the panel opens. It is advice: a failed check hides the line and blocks nothing.
  const sender = useQuery({
    queryKey: ["issues", "sender-check"],
    queryFn: issuesApi.senderCheck,
    enabled: open,
    staleTime: 60_000,
    retry: false,
  });
  // Every email goes to one topic. Asked only when the panel opens.
  const topics = useQuery({
    queryKey: ["topics"],
    queryFn: topicsApi.list,
    enabled: open,
    staleTime: 60_000,
  });
  const sendTest = useMutation({
    mutationFn: () => issuesApi.test(postId),
    onMutate: () => {
      setProblem(null);
      setTestNote(null);
    },
    onSuccess: () => setTestNote(TEST_SENT_NOTE),
    onError: (error) => setProblem(problemText(error)),
  });

  useEffect(() => {
    if (open) first.current?.focus();
  }, [open]);

  // A person who cannot see readers cannot send either. They see no button.
  if (issue.isPending || counts.isPending || counts.isError || issue.isError) return null;

  if (issue.data) {
    const view = issueStatusView(issue.data);
    return (
      <Link
        to="/newsletter"
        title={issue.data.failure || undefined}
        className={`flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs ${
          view.tone === "bad"
            ? "border-danger-border bg-danger-tint text-danger-ink"
            : "border-subtle bg-element text-ink"
        }`}
      >
        <Mail size={11} aria-hidden />
        {emailedNote(issue.data)}
      </Link>
    );
  }

  const readers = counts.data.byStatus.confirmed;
  const choice = later ? readScheduleValue(when) : null;

  const topic = topics.isSuccess ? topicState(topics.data, pickedTopic) : null;
  const topicId = topic ? chosenTopicId(topic) : null;

  function submit() {
    setProblem(null);
    if (topicId === null) {
      setProblem("Choose a topic first.");
      return;
    }
    if (later) {
      const picked = readScheduleValue(when);
      if (!picked.ok) {
        setProblem(picked.message);
        return;
      }
      send.mutate({ scheduledAt: picked.iso, topicId });
    } else {
      send.mutate({ topicId });
    }
  }

  return (
    <span className="relative">
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => {
          setOpen((now) => !now);
          setProblem(null);
        }}
        className={`${BUTTON} gap-1.5`}
      >
        <Mail size={14} aria-hidden />
        Email to readers
      </button>
      {open ? (
        <div
          role="dialog"
          aria-label="Email this post"
          onKeyDown={(event) => {
            if (event.key === "Escape") setOpen(false);
          }}
          className="absolute top-10 right-0 z-10 w-80 rounded-lg border border-subtle bg-raised p-4 text-[13px] shadow-lg"
        >
          <h2 className="text-sm font-semibold">Email this post</h2>
          {readers === 0 ? (
            <p className="mt-2 text-muted">
              No reader has confirmed yet, so there is nobody to email. Readers appear here after
              they click the link in the confirm email.
            </p>
          ) : (
            <p className="mt-2 text-muted">
              {readersLabel(readers)} will get it. Each email has an unsubscribe link. A post can be
              emailed once.
            </p>
          )}
          {sender.data ? (
            <p
              className={`mt-2 flex items-start gap-1.5 text-xs ${
                sender.data.state === "ok" ? "text-success-ink" : "text-danger-ink"
              }`}
            >
              {sender.data.state === "ok" ? (
                <CircleCheck size={13} className="mt-px shrink-0" aria-hidden />
              ) : (
                <TriangleAlert size={13} className="mt-px shrink-0" aria-hidden />
              )}
              <span>
                {sender.data.message}
                {sender.data.state === "ok" ? null : (
                  <>
                    {" "}
                    <Link to="/settings/email" className="underline">
                      Open email settings
                    </Link>
                  </>
                )}
              </span>
            </p>
          ) : null}
          <div className="mt-3">
            {topics.isPending ? <p className="text-xs text-muted">Loading topics…</p> : null}
            {topics.isError ? (
              <p role="alert" className="text-xs text-danger-ink">
                {problemText(topics.error)}
              </p>
            ) : null}
            {topic?.kind === "none" ? (
              <p className="flex items-start gap-1.5 text-xs text-danger-ink">
                <TriangleAlert size={13} className="mt-px shrink-0" aria-hidden />
                <span>
                  There is no topic yet. Every email goes to one topic.{" "}
                  <Link to="/settings/email" className="underline">
                    Add a topic
                  </Link>
                </span>
              </p>
            ) : null}
            {topic?.kind === "one" ? (
              <p className="text-xs text-muted">
                Topic: <span className="font-medium text-ink">{topic.topic.name}</span>.{" "}
                {defaultNote(topic.topic)}
              </p>
            ) : null}
            {topic?.kind === "choose" ? (
              <>
                <label htmlFor="email-topic" className="mb-1 block text-xs font-medium">
                  Topic
                </label>
                <select
                  id="email-topic"
                  value={topic.picked}
                  onChange={(event) => setPickedTopic(event.target.value)}
                  className="h-8 w-full rounded-md border border-control bg-raised px-2 text-[13px] text-ink"
                >
                  <option value="">Choose a topic</option>
                  {topic.topics.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </select>
              </>
            ) : null}
          </div>
          <fieldset className="mt-3">
            <legend className="sr-only">When</legend>
            <label className="flex items-center gap-2 py-1">
              <input
                ref={first}
                type="radio"
                name="when"
                checked={!later}
                onChange={() => setLater(false)}
              />
              As soon as I press the button
            </label>
            <label className="flex items-center gap-2 py-1">
              <input
                type="radio"
                name="when"
                checked={later}
                onChange={() => {
                  setLater(true);
                  if (when === "") setWhen(defaultScheduleValue());
                }}
              />
              At a set time
            </label>
            {later ? (
              <input
                type="datetime-local"
                aria-label="Send at"
                value={when}
                onChange={(event) => setWhen(event.target.value)}
                className="mt-1 h-8 w-full rounded-md border border-control bg-raised px-2 text-[13px] text-ink"
              />
            ) : null}
          </fieldset>
          {problem ? (
            <p role="alert" className="mt-2 text-xs text-danger-ink">
              {problem}
            </p>
          ) : null}
          {testNote ? (
            <p role="status" className="mt-2 text-xs text-muted">
              {testNote}
            </p>
          ) : null}
          <button
            type="button"
            disabled={sendTest.isPending}
            onClick={() => sendTest.mutate()}
            className={`${BUTTON} mt-3`}
          >
            {sendTest.isPending ? "Sending the test…" : "Send a test to me"}
          </button>
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              disabled={
                send.isPending ||
                readers === 0 ||
                topicId === null ||
                (choice !== null && !choice.ok)
              }
              onClick={submit}
              className="flex h-8 items-center rounded-md bg-accent px-3 text-[13px] font-medium text-on-accent hover:bg-accent-hover disabled:opacity-50"
            >
              {sendButtonLabel(readers, choice?.ok ? choice.label : later ? "" : null)}
            </button>
            <button
              type="button"
              disabled={send.isPending}
              onClick={() => setOpen(false)}
              className={BUTTON}
            >
              Cancel
            </button>
          </div>
        </div>
      ) : null}
    </span>
  );
}
