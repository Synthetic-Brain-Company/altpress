import { Alert, Button, Field, Input, Page, PageHeader, Segmented, Skeleton } from "@altpress/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ArrowLeft, Mail } from "lucide-react";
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

// The email is drawn on white in both themes, because most inboxes are light (docs/SCREENS.md,
// rule 8). It is a fixed colour, not a theme colour, so it has a name here.
const EMAIL_PAPER = "#ffffff";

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

  if (post.isPending) {
    return (
      <Page>
        <p className="sr-only">Loading the post…</p>
        <Skeleton rows={3} />
      </Page>
    );
  }
  if (post.isError) {
    return (
      <Page>
        <Alert kind="danger">{problemText(post.error)}</Alert>
      </Page>
    );
  }

  const fromName = settings.data?.fromName || "Your publication";
  const inbox = preview.data
    ? `${fromName} · ${preview.data.subject} — ${preview.data.preview}`
    : null;

  return (
    <Page>
      <PageHeader
        title="Email preview"
        back={
          <Link
            to="/posts/$id"
            params={{ id }}
            className="inline-flex items-center gap-1.5 underline"
          >
            <ArrowLeft size={14} aria-hidden />
            Back to the post
          </Link>
        }
        description={`This is how “${post.data.title}” will look in an inbox. Nothing is sent from this page.`}
      />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
        <div className="flex flex-col gap-4">
          <Field
            label="Subject line"
            htmlFor="preview-subject"
            help={
              subject.trim() === ""
                ? "Empty: the title of the post is used."
                : emailLengthHint(subject.trim().length, EMAIL_SUBJECT_HINT)
            }
          >
            <Input
              id="preview-subject"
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
            />
          </Field>
          <Field
            label="Preview text"
            htmlFor="preview-text"
            help={
              previewText.trim() === ""
                ? "Empty: the start of the post is used."
                : emailLengthHint(previewText.trim().length, EMAIL_PREVIEW_HINT)
            }
          >
            <Input
              id="preview-text"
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
            />
          </Field>

          {settings.data ? (
            <p className="text-caption text-muted">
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
            <Button icon={Mail} disabled={sendTest.isPending} onClick={() => sendTest.mutate()}>
              {sendTest.isPending ? "Sending the test…" : "Send a test to me"}
            </Button>
            {testNote ? (
              <p role="status" className="text-caption text-muted">
                {testNote}
              </p>
            ) : null}
            {problem ? <Alert kind="danger">{problem}</Alert> : null}
          </div>
        </div>

        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Segmented
              label="Device"
              value={device}
              options={[
                { id: "desktop", label: "Desktop" },
                { id: "phone", label: "Phone" },
              ]}
              onChange={(id) => setDevice(id as Device)}
            />
            <Segmented
              label="Mail app"
              value={dark ? "dark" : "light"}
              options={[
                { id: "light", label: "Light mail app" },
                { id: "dark", label: "Dark mail app" },
              ]}
              onChange={(id) => setDark(id === "dark")}
            />
          </div>
          {dark ? (
            <p className="mt-2 text-caption text-muted">
              This is only a guess. Mail apps change colours in their own way.
            </p>
          ) : null}

          <div className="mt-3 rounded-lg border border-subtle bg-element p-4">
            {inbox ? (
              <p
                role="status"
                aria-label="Inbox line"
                className="mb-3 overflow-hidden rounded-md border border-subtle bg-raised px-3 py-2 text-body-sm text-ellipsis whitespace-nowrap"
              >
                {inbox}
              </p>
            ) : null}
            {preview.isPending ? (
              <p className="text-body-sm text-muted">Building the email…</p>
            ) : null}
            {preview.isError ? <Alert kind="danger">{problemText(preview.error)}</Alert> : null}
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
                    backgroundColor: EMAIL_PAPER,
                    filter: dark ? "invert(1) hue-rotate(180deg)" : undefined,
                  }}
                  className="rounded-md border border-subtle"
                />
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </Page>
  );
}
