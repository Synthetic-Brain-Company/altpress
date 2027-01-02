import { Alert, Button, Field, InlineError, Input, Select } from "@altpress/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Mail } from "lucide-react";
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
        className={`flex items-center gap-1 rounded-full border px-2 text-caption ${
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
      <Button
        icon={Mail}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => {
          setOpen((now) => !now);
          setProblem(null);
        }}
      >
        Email to readers
      </Button>
      {open ? (
        <div
          role="dialog"
          aria-label="Email this post"
          onKeyDown={(event) => {
            if (event.key === "Escape") setOpen(false);
          }}
          className="absolute top-12 right-0 z-(--z-dropdown) flex w-80 flex-col gap-3 rounded-lg border border-subtle bg-raised p-4 text-body-sm shadow-2"
        >
          <h2 className="text-heading-sm">Email this post</h2>
          {readers === 0 ? (
            <p className="text-muted">
              No reader has confirmed yet, so there is nobody to email. Readers appear here after
              they click the link in the confirm email.
            </p>
          ) : (
            <p className="text-muted">
              {readersLabel(readers)} will get it. Each email has an unsubscribe link. A post can be
              emailed once.
            </p>
          )}
          {sender.data ? (
            <Alert kind={sender.data.state === "ok" ? "success" : "danger"}>
              {sender.data.message}
              {sender.data.state === "ok" ? null : (
                <>
                  {" "}
                  <Link to="/settings/email" className="underline">
                    Open email settings
                  </Link>
                </>
              )}
            </Alert>
          ) : null}
          <div>
            {topics.isPending ? <p className="text-caption text-muted">Loading topics…</p> : null}
            {topics.isError ? <Alert kind="danger">{problemText(topics.error)}</Alert> : null}
            {topic?.kind === "none" ? (
              <Alert kind="danger">
                There is no topic yet. Every email goes to one topic.{" "}
                <Link to="/settings/email" className="underline">
                  Add a topic
                </Link>
              </Alert>
            ) : null}
            {topic?.kind === "one" ? (
              <p className="text-caption text-muted">
                Topic: <span className="font-medium text-ink">{topic.topic.name}</span>.{" "}
                {defaultNote(topic.topic)}
              </p>
            ) : null}
            {topic?.kind === "choose" ? (
              <Field label="Topic" htmlFor="email-topic">
                <Select
                  id="email-topic"
                  value={topic.picked}
                  onChange={(event) => setPickedTopic(event.target.value)}
                >
                  <option value="">Choose a topic</option>
                  {topic.topics.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </Select>
              </Field>
            ) : null}
          </div>
          <fieldset>
            <legend className="sr-only">When</legend>
            <label className="flex items-center gap-2 py-1">
              <input
                ref={first}
                type="radio"
                name="when"
                className="accent-accent"
                checked={!later}
                onChange={() => setLater(false)}
              />
              As soon as I press the button
            </label>
            <label className="flex items-center gap-2 py-1">
              <input
                type="radio"
                name="when"
                className="accent-accent"
                checked={later}
                onChange={() => {
                  setLater(true);
                  if (when === "") setWhen(defaultScheduleValue());
                }}
              />
              At a set time
            </label>
            {later ? (
              <div className="mt-1">
                <Input
                  type="datetime-local"
                  aria-label="Send at"
                  value={when}
                  onChange={(event) => setWhen(event.target.value)}
                />
              </div>
            ) : null}
          </fieldset>
          {problem ? <InlineError>{problem}</InlineError> : null}
          {testNote ? (
            <p role="status" className="text-caption text-muted">
              {testNote}
            </p>
          ) : null}
          <div>
            <Button disabled={sendTest.isPending} onClick={() => sendTest.mutate()}>
              {sendTest.isPending ? "Sending the test…" : "Send a test to me"}
            </Button>
          </div>
          <div className="flex gap-2">
            <Button
              kind="primary"
              disabled={
                send.isPending ||
                readers === 0 ||
                topicId === null ||
                (choice !== null && !choice.ok)
              }
              onClick={submit}
            >
              {sendButtonLabel(readers, choice?.ok ? choice.label : later ? "" : null)}
            </Button>
            <Button disabled={send.isPending} onClick={() => setOpen(false)}>
              Cancel
            </Button>
          </div>
        </div>
      ) : null}
    </span>
  );
}
