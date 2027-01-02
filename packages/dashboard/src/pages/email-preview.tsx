import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ArrowLeft, Mail, Monitor, Moon, Smartphone, Sun } from "lucide-react";
import { useEffect, useState } from "react";
import { editorApi } from "../lib/editor";
import { issuesApi, TEST_SENT_NOTE } from "../lib/issues";
import {
  EMAIL_PREVIEW_HINT,
  EMAIL_SUBJECT_HINT,
  emailLengthHint,
  saveSeoField,
} from "../lib/post-settings";
import { ApiProblem, settingsApi } from "../lib/settings-api";

const BUTTON =
  "flex h-8 items-center gap-1.5 rounded-md border border-control bg-raised px-3 text-[13px] font-medium text-ink hover:bg-hover disabled:opacity-50";
const FIELD =
  "h-8 w-full rounded-md border border-control bg-raised px-2 text-[13px] text-ink disabled:opacity-50";
const PRESSED = "border-accent bg-selected text-accent-ink";

function problemText(error: unknown): string {
  return error instanceof ApiProblem
    ? error.message
    : "Something went wrong. Reload the page and try again.";
}

type Device = "desktop" | "phone";

/**
 * The post as readers get it in their inbox (docs/SCREENS.md, screen 9). The email is built on
 * the server from the saved post, so what shows here is what a send would use. Nothing is sent.
 */
export function EmailPreview({ id }: { id: string }) {
  const queryClient = useQueryClient();
  const post = useQuery({ queryKey: ["posts", "detail", id], queryFn: () => editorApi.get(id) });
  const preview = useQuery({
    queryKey: ["email-preview", id],
    queryFn: () => issuesApi.preview(id),
  });
  // Only the owner can read these. For an editor the line about the sender stays out.
  const settings = useQuery({
    queryKey: ["settings", "email"],
    queryFn: settingsApi.get,
    retry: false,
  });

  const [subject, setSubject] = useState("");
  const [previewText, setPreviewText] = useState("");
  const [device, setDevice] = useState<Device>("desktop");
  const [dark, setDark] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [testNote, setTestNote] = useState<string | null>(null);

  const loaded = post.data;
  useEffect(() => {
    if (!loaded) return;
    setSubject(loaded.emailSubject);
    setPreviewText(loaded.emailPreview);
  }, [loaded]);

  const save = useMutation({
    mutationFn: (input: { field: "emailSubject" | "emailPreview"; value: string }) =>
      saveSeoField(id, input.field, input.value.trim()),
    onSuccess: () => {
      setProblem(null);
      void queryClient.invalidateQueries({ queryKey: ["email-preview", id] });
      void queryClient.invalidateQueries({ queryKey: ["posts"] });
    },
    onError: (error) => setProblem(problemText(error)),
  });
  const sendTest = useMutation({
    mutationFn: () => issuesApi.test(id),
    onMutate: () => {
      setProblem(null);
      setTestNote(null);
    },
    onSuccess: () => setTestNote(TEST_SENT_NOTE),
    onError: (error) => setProblem(problemText(error)),
  });

  if (post.isPending) return <p className="px-8 py-6 text-[13px] text-muted">Loading the post…</p>;
  if (post.isError) {
    return (
      <p role="alert" className="px-8 py-6 text-[13px] text-danger-ink">
        {problemText(post.error)}
      </p>
    );
  }

  const fromName = settings.data?.fromName || "Your publication";
  const inbox = preview.data
    ? `${fromName} · ${preview.data.subject} — ${preview.data.preview}`
    : null;

  return (
    <div className="px-4 py-6 lg:px-8">
      <Link
        to="/posts/$id"
        params={{ id }}
        className="mb-3 inline-flex items-center gap-1.5 text-[13px] text-accent-ink underline"
      >
        <ArrowLeft size={14} aria-hidden />
        Back to the post
      </Link>
      <h1 className="text-2xl leading-8 font-semibold tracking-[-0.01em]">Email preview</h1>
      <p className="mt-1 text-[13px] text-muted">
        This is how “{post.data.title}” will look in an inbox. Nothing is sent from this page.
      </p>

      <div className="mt-5 grid gap-6 lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
        <div className="flex flex-col gap-4 text-[13px]">
          <label className="flex flex-col gap-1">
            <span className="font-medium text-ink">Subject line</span>
            <input
              type="text"
              maxLength={150}
              value={subject}
              placeholder={post.data.title}
              onChange={(event) => setSubject(event.target.value)}
              onBlur={() => {
                if (subject.trim() !== post.data.emailSubject) {
                  save.mutate({ field: "emailSubject", value: subject });
                }
              }}
              className={FIELD}
            />
            <span className="text-xs text-muted">
              {subject.trim() === ""
                ? "Empty: the title of the post is used."
                : emailLengthHint(subject.trim().length, EMAIL_SUBJECT_HINT)}
            </span>
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-medium text-ink">Preview text</span>
            <input
              type="text"
              maxLength={200}
              value={previewText}
              placeholder="The first words of the post"
              onChange={(event) => setPreviewText(event.target.value)}
              onBlur={() => {
                if (previewText.trim() !== post.data.emailPreview) {
                  save.mutate({ field: "emailPreview", value: previewText });
                }
              }}
              className={FIELD}
            />
            <span className="text-xs text-muted">
              {previewText.trim() === ""
                ? "Empty: the start of the post is used."
                : emailLengthHint(previewText.trim().length, EMAIL_PREVIEW_HINT)}
            </span>
          </label>

          {settings.data ? (
            <p className="text-xs text-muted">
              {settings.data.fromName || settings.data.fromAddress ? (
                <>
                  From{" "}
                  <span className="font-medium text-ink">
                    {settings.data.fromName || settings.data.fromAddress}
                  </span>
                  {settings.data.fromName && settings.data.fromAddress
                    ? ` <${settings.data.fromAddress}>`
                    : null}
                  .{" "}
                </>
              ) : (
                "The sender is not set yet. "
              )}
              <Link to="/settings/email" className="underline">
                Change in email settings
              </Link>
            </p>
          ) : null}

          <div className="flex flex-col items-start gap-2 border-t border-subtle pt-4">
            <button
              type="button"
              disabled={sendTest.isPending}
              onClick={() => sendTest.mutate()}
              className={BUTTON}
            >
              <Mail size={14} aria-hidden />
              {sendTest.isPending ? "Sending the test…" : "Send a test to me"}
            </button>
            {testNote ? (
              <p role="status" className="text-xs text-muted">
                {testNote}
              </p>
            ) : null}
            {problem ? (
              <p role="alert" className="text-xs text-danger-ink">
                {problem}
              </p>
            ) : null}
          </div>
        </div>

        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="flex gap-1">
              <button
                type="button"
                aria-pressed={device === "desktop"}
                onClick={() => setDevice("desktop")}
                className={`${BUTTON} ${device === "desktop" ? PRESSED : ""}`}
              >
                <Monitor size={14} aria-hidden />
                Desktop
              </button>
              <button
                type="button"
                aria-pressed={device === "phone"}
                onClick={() => setDevice("phone")}
                className={`${BUTTON} ${device === "phone" ? PRESSED : ""}`}
              >
                <Smartphone size={14} aria-hidden />
                Phone
              </button>
            </span>
            <span className="flex gap-1">
              <button
                type="button"
                aria-pressed={!dark}
                onClick={() => setDark(false)}
                className={`${BUTTON} ${dark ? "" : PRESSED}`}
              >
                <Sun size={14} aria-hidden />
                Light mail app
              </button>
              <button
                type="button"
                aria-pressed={dark}
                onClick={() => setDark(true)}
                className={`${BUTTON} ${dark ? PRESSED : ""}`}
              >
                <Moon size={14} aria-hidden />
                Dark mail app
              </button>
            </span>
          </div>
          {dark ? (
            <p className="mt-2 text-xs text-muted">
              This is only a guess. Mail apps change colours in their own way.
            </p>
          ) : null}

          <div className="mt-3 rounded-lg border border-subtle bg-element p-4">
            {inbox ? (
              <p
                role="status"
                aria-label="Inbox line"
                className="mb-3 overflow-hidden rounded-md border border-subtle bg-raised px-3 py-2 text-[13px] text-ellipsis whitespace-nowrap"
              >
                {inbox}
              </p>
            ) : null}
            {preview.isPending ? (
              <p className="text-[13px] text-muted">Building the email…</p>
            ) : null}
            {preview.isError ? (
              <p role="alert" className="text-[13px] text-danger-ink">
                {problemText(preview.error)}
              </p>
            ) : null}
            {preview.data ? (
              <div className="flex justify-center">
                {/* The frame is always on a light background: most inboxes are light. */}
                <iframe
                  title="Email preview"
                  sandbox=""
                  srcDoc={preview.data.html}
                  style={{
                    width: device === "phone" ? 375 : 640,
                    maxWidth: "100%",
                    height: 640,
                    filter: dark ? "invert(1) hue-rotate(180deg)" : undefined,
                  }}
                  className="rounded-md border border-subtle bg-white"
                />
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
