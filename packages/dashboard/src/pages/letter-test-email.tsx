import { Button } from "@altpress/ui";
import { useMutation } from "@tanstack/react-query";
import { Mail } from "lucide-react";
import { issuesApi, TEST_SENT_NOTE } from "../lib/issues";
import { ApiProblem } from "../lib/settings-api";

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
      <Button size="sm" icon={Mail} disabled={send.isPending} onClick={() => send.mutate()}>
        {send.isPending ? "Sending the test…" : "Send a test to me"}
      </Button>
      <p className="mt-1 text-caption text-muted">
        The test goes only to your own address. It uses the subject line and preview text you put in
        the email. If you picked none, it uses the post title.
      </p>
      {send.isSuccess ? (
        <p role="status" className="mt-1 text-caption text-muted">
          {TEST_SENT_NOTE}
        </p>
      ) : null}
      {send.isError ? (
        <p role="alert" className="mt-1 text-caption text-danger-ink">
          {send.error instanceof ApiProblem
            ? send.error.message
            : "Something went wrong. Reload the page and try again."}
        </p>
      ) : null}
    </div>
  );
}
