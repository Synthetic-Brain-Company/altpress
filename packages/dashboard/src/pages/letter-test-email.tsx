import { useMutation } from "@tanstack/react-query";
import { Mail } from "lucide-react";
import { issuesApi, TEST_SENT_NOTE } from "../lib/issues";
import { ApiProblem } from "../lib/settings-api";

const BUTTON =
  "flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-control bg-raised px-3 text-[13px] font-medium text-ink hover:bg-hover disabled:opacity-50";

/**
 * "Send a test to me" for the Newsletter agent's letter (D-136). It sends the draft post as an
 * email to the signed-in person's own address and to nobody else, with the same call as the Email
 * panel in the editor. The address is never taken from the page. A key cannot do it, and it needs
 * no approval because it never leaves the writer. The server has the limit (10 an hour) and says
 * so in its own words. The email uses the subject and preview the writer put in the post.
 */
export function LetterTestEmail({ postId }: { postId: string }) {
  const send = useMutation({ mutationFn: () => issuesApi.test(postId) });
  return (
    <div className="mt-3">
      <button
        type="button"
        disabled={send.isPending}
        onClick={() => send.mutate()}
        className={`${BUTTON} inline-flex`}
      >
        <Mail size={14} aria-hidden />
        {send.isPending ? "Sending the test…" : "Send a test to me"}
      </button>
      <p className="mt-1 text-xs text-muted">
        The test goes only to your own address. It uses the subject line and preview text you put in
        the email. If you picked none, it uses the post title.
      </p>
      {send.isSuccess ? (
        <p role="status" className="mt-1 text-xs text-muted">
          {TEST_SENT_NOTE}
        </p>
      ) : null}
      {send.isError ? (
        <p role="alert" className="mt-1 text-xs text-danger-ink">
          {send.error instanceof ApiProblem
            ? send.error.message
            : "Something went wrong. Reload the page and try again."}
        </p>
      ) : null}
    </div>
  );
}
