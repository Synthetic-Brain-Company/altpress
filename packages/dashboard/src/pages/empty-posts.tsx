import { Download, FileText, Pencil } from "lucide-react";
import { useNewPost } from "../lib/use-new-post";

/** The posts page before there is a post. Import waits for the importers. */
export function EmptyPosts() {
  const newPost = useNewPost();
  return (
    <div className="px-8 py-6">
      <h1 className="text-2xl leading-8 font-semibold tracking-[-0.01em]">Posts</h1>
      <div className="mx-auto mt-32 flex max-w-md flex-col items-center text-center">
        <span className="mb-4 inline-flex size-10 items-center justify-center rounded-lg bg-element text-muted">
          <FileText size={20} strokeWidth={1.5} aria-hidden />
        </span>
        <h2 className="text-base font-semibold">Your first post goes here</h2>
        <p className="mt-1 text-[13px] text-muted">
          Write something new, or bring your posts from Substack or WordPress.
        </p>
        <div className="mt-4 flex gap-2">
          <button
            type="button"
            disabled={newPost.isPending}
            onClick={() => newPost.mutate()}
            className="flex h-8 items-center gap-1.5 rounded-md bg-accent px-3 text-[13px] font-medium text-on-accent hover:bg-accent-hover disabled:opacity-50"
          >
            <Pencil size={14} aria-hidden />
            Write a post
          </button>
          <button
            type="button"
            disabled
            title="Import comes soon"
            className="flex h-8 items-center gap-1.5 rounded-md border border-control bg-raised px-3 text-[13px] font-medium text-ink"
          >
            <Download size={14} aria-hidden />
            Import posts
          </button>
        </div>
        {newPost.isError ? (
          <p role="alert" className="mt-3 text-xs text-danger-ink">
            Could not start a post. Try again.
          </p>
        ) : null}
        <p className="mt-8 text-xs text-muted">
          Tip: press Ctrl K anywhere to search or jump to a page.
        </p>
      </div>
    </div>
  );
}
