import { Button, buttonClass, EmptyState, InlineError, Page, PageHeader } from "@altpress/ui";
import { Link } from "@tanstack/react-router";
import { Download, FileText, Pencil } from "lucide-react";
import { useNewPost } from "../lib/use-new-post";

/** The posts page before there is a post. Import posts opens the Import and export page. */
export function EmptyPosts() {
  const newPost = useNewPost();
  return (
    <Page>
      <PageHeader title="Posts" />
      <EmptyState
        icon={FileText}
        title="Your first post goes here"
        action={
          <div className="flex flex-col items-center gap-3">
            <div className="flex gap-2">
              <Button
                kind="primary"
                icon={Pencil}
                disabled={newPost.isPending}
                onClick={() => newPost.mutate()}
              >
                Write a post
              </Button>
              <Link to="/data" className={buttonClass({})}>
                <Download size={16} aria-hidden />
                Import posts
              </Link>
            </div>
            {newPost.isError ? <InlineError>Could not start a post. Try again.</InlineError> : null}
            <p className="text-caption text-muted">
              Tip: press Ctrl K anywhere to search or jump to a page.
            </p>
          </div>
        }
      >
        Write something new, or bring your posts from Substack or WordPress.
      </EmptyState>
    </Page>
  );
}
