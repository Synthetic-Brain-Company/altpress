import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ArrowLeft, Check, Copy, Loader, Pencil, RotateCcw, Sparkles, Trash2 } from "lucide-react";
import { type FormEvent, useEffect, useRef, useState } from "react";
import {
  canWrite,
  cleanNote,
  type DeletedLetter,
  type LetterDraft,
  LINE_KINDS,
  type LineKind,
  letterDate,
  MAX_LETTER_POSTS,
  NOTE_MAX,
  newsletterWritingApi,
  nextAttempt,
  pickedLabel,
  togglePost,
} from "../lib/newsletter-writing";
import { saveSeoField } from "../lib/post-settings";
import { dateLabel, postsApi } from "../lib/posts";
import { packDate, researchApi } from "../lib/research";
import { ApiProblem } from "../lib/settings-api";
import { DeleteForGood } from "./delete-for-good";
import { EmptyTrash } from "./empty-trash";
import { LetterImageCheck } from "./letter-image-check";
import { LetterLinkCheck } from "./letter-link-check";
import { LetterTestEmail } from "./letter-test-email";
import { StatusChip } from "./posts";

const SECONDARY_BUTTON =
  "flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-control bg-raised px-3 text-[13px] font-medium text-ink hover:bg-hover disabled:opacity-50";
const MAIN_BUTTON =
  "flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md bg-accent px-3 text-[13px] font-medium text-on-accent hover:bg-accent-hover disabled:opacity-50";
const TEXTAREA =
  "w-full rounded-md border border-control bg-raised px-2 py-1.5 text-base text-ink placeholder:text-placeholder md:text-[13px]";
const FIELD =
  "h-9 w-full rounded-md border border-control bg-raised px-2 text-base text-ink placeholder:text-placeholder md:text-[13px]";
const CARD = "rounded-lg border border-subtle bg-raised p-4 shadow-1";

function problemText(error: unknown): string {
  return error instanceof ApiProblem
    ? error.message
    : "Something went wrong. Reload the page and try again.";
}

function Problem({ children }: { children: React.ReactNode }) {
  return (
    <p
      role="alert"
      className="mt-2 rounded-md border border-danger-border bg-danger-tint px-2 py-1.5 text-xs text-danger-ink"
    >
      {children}
    </p>
  );
}

/** One suggested line with a button that copies it, and one that puts it in the email. */
function CopyLine({
  text,
  label,
  useLabel,
  postId,
  field,
}: {
  text: string;
  label: string;
  useLabel: string;
  postId: string;
  field: "emailSubject" | "emailPreview";
}) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  const [use, setUse] = useState<"idle" | "saving" | "used" | "failed">("idle");
  async function useIt() {
    setUse("saving");
    try {
      await saveSeoField(postId, field, text);
      setUse("used");
    } catch {
      setUse("failed");
    }
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setState("copied");
    } catch {
      setState("failed");
    }
  }
  return (
    <li className="flex items-start justify-between gap-3 py-2">
      <span className="text-[13px] text-ink">{text}</span>
      <span className="flex shrink-0 flex-col items-end gap-1">
        <span className="flex gap-2">
          <button type="button" onClick={copy} aria-label={label} className={SECONDARY_BUTTON}>
            {state === "copied" ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />}
            {state === "copied" ? "Copied" : "Copy"}
          </button>
          <button
            type="button"
            onClick={() => void useIt()}
            disabled={use === "saving"}
            aria-label={useLabel}
            className={SECONDARY_BUTTON}
          >
            {use === "used" ? <Check size={14} aria-hidden /> : null}
            {use === "used" ? "In the email" : use === "saving" ? "Saving" : "Use in the email"}
          </button>
        </span>
        {use === "failed" ? (
          <span role="alert" className="text-xs text-danger-ink">
            Could not save the line. Try again.
          </span>
        ) : null}
        {state === "failed" ? (
          <span role="alert" className="text-xs text-danger-ink">
            Could not copy. Select the words and copy them.
          </span>
        ) : null}
      </span>
    </li>
  );
}

function Lines({
  id,
  heading,
  lines,
  kind,
  postId,
}: {
  id: string;
  heading: string;
  lines: string[];
  kind: LineKind;
  postId: string;
}) {
  const { noun, field } = LINE_KINDS[kind];
  return (
    <section aria-labelledby={id} className="mt-4">
      <h3 id={id} className="text-[13px] font-semibold text-ink">
        {heading}
      </h3>
      <ul className="mt-1 divide-y divide-subtle">
        {lines.map((line, index) => (
          <CopyLine
            key={line}
            text={line}
            label={`Copy ${noun} ${index + 1}`}
            useLabel={`Use ${noun} ${index + 1} in the email`}
            postId={postId}
            field={field}
          />
        ))}
      </ul>
    </section>
  );
}

/** The agent's letter: where it is, the lines it suggests, and a way into the editor. */
export function DraftView({ draft }: { draft: LetterDraft }) {
  return (
    <section aria-labelledby="letter-title" className={`${CARD} border-l-4 border-l-agent-solid`}>
      <div className="flex items-start gap-3">
        <span
          className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-agent-solid text-on-agent"
          aria-hidden
        >
          <Sparkles size={14} />
        </span>
        <div>
          <h2 id="letter-title" className="text-base font-semibold">
            {draft.title || "Untitled letter"}
          </h2>
          <p className="mt-0.5 text-xs text-muted">
            Letter by the Newsletter writing agent, {letterDate(draft.createdAt)}. It is a draft.
            Nothing was sent. Read it and change it before you use it.
          </p>
        </div>
      </div>
      {draft.note !== "" ? (
        <p className="mt-3 text-xs text-muted">Your note: {draft.note}</p>
      ) : null}
      {draft.researchPackId !== "" ? (
        <p className="mt-1 text-xs text-muted">
          It also used a research pack. Check each fact in the letter against the pack.
        </p>
      ) : null}
      <div className="mt-3">
        <Link
          to="/posts/$id"
          params={{ id: draft.postId }}
          className={`${SECONDARY_BUTTON} inline-flex`}
        >
          <Pencil size={14} aria-hidden />
          Open the draft in the editor
        </Link>
        <LetterTestEmail postId={draft.postId} />
        <LetterLinkCheck letterId={draft.id} />
        <LetterImageCheck letterId={draft.id} />
      </div>
      <Lines
        id="subject-lines"
        heading="Subject lines"
        lines={draft.subjects}
        kind="subject"
        postId={draft.postId}
      />
      <Lines
        id="preview-texts"
        heading="Preview texts"
        lines={draft.previews}
        kind="preview"
        postId={draft.postId}
      />
      <p className="mt-3 text-xs text-muted">
        "Use in the email" puts the line in the draft. You can change it later in the post settings,
        under Email. The post title stays as it is.
      </p>
    </section>
  );
}

/**
 * Deletes the open letter, after a second press. The draft post goes to the trash for 30 days and
 * the letter waits there with it: restoring the post brings the letter back (D-123). A letter that
 * is already gone counts as deleted.
 */
export function DeleteLetter({
  draft,
  onDeleted,
  startConfirming = false,
}: {
  draft: LetterDraft;
  onDeleted: () => void;
  /** Tests start with the question showing. */
  startConfirming?: boolean;
}) {
  const client = useQueryClient();
  const [confirming, setConfirming] = useState(startConfirming);
  const remove = useMutation({
    mutationFn: async () => {
      try {
        await newsletterWritingApi.remove(draft.id);
      } catch (problem) {
        if (!(problem instanceof ApiProblem && problem.code === "not_found")) throw problem;
      }
    },
    onSuccess: () => {
      client.invalidateQueries({ queryKey: ["newsletter-drafts"] });
      client.invalidateQueries({ queryKey: ["newsletter-trash"] });
      client.invalidateQueries({ queryKey: ["posts"] });
      onDeleted();
    },
  });

  if (!confirming) {
    return (
      <div>
        <button type="button" onClick={() => setConfirming(true)} className={SECONDARY_BUTTON}>
          <Trash2 size={14} aria-hidden />
          Delete this letter
        </button>
      </div>
    );
  }
  return (
    <section
      aria-label="Confirm delete"
      className="rounded-md border border-danger-border bg-danger-tint p-3"
    >
      <p className="text-[13px] text-danger-ink">
        Delete this letter and its draft post? The draft post goes to the trash for 30 days. If you
        restore the post from the trash, the letter and its lines come back. After 30 days both are
        deleted for good.
      </p>
      <div className="mt-2 flex gap-2">
        <button
          type="button"
          disabled={remove.isPending}
          onClick={() => remove.mutate()}
          className="flex h-8 items-center gap-1.5 rounded-md border border-danger-border bg-raised px-3 text-[13px] font-medium text-danger-ink disabled:opacity-70"
        >
          <Trash2 size={14} aria-hidden />
          {remove.isPending ? "Deleting…" : "Delete letter"}
        </button>
        <button type="button" onClick={() => setConfirming(false)} className={SECONDARY_BUTTON}>
          Keep letter
        </button>
      </div>
      {remove.isError ? <Problem>{problemText(remove.error)}</Problem> : null}
    </section>
  );
}

/** A list of the writer's research packs to add to the letter, or none. */
export function PackPicker({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  const packs = useQuery({
    queryKey: ["research-packs", "letter"],
    queryFn: () => researchApi.list(),
  });
  const items = packs.data?.items ?? [];
  const known = items.some((item) => item.id === value);
  return (
    <div className="mt-3">
      <label htmlFor="letter-pack" className="mb-1 block text-xs font-medium">
        A research pack (optional)
      </label>
      <select
        id="letter-pack"
        value={known ? value : ""}
        disabled={packs.isPending || items.length === 0}
        aria-describedby="letter-pack-help"
        onChange={(event) => onChange(event.target.value)}
        className={FIELD}
      >
        <option value="">No research pack</option>
        {items.map((item) => (
          <option key={item.id} value={item.id}>
            {item.question} ({packDate(item.createdAt)})
          </option>
        ))}
      </select>
      <p id="letter-pack-help" className="mt-1 text-xs text-muted">
        {packs.isPending
          ? "Loading packs…"
          : packs.isError
            ? "The packs did not load. You can still write the letter without one."
            : items.length === 0
              ? "You have no research packs yet. Ask the Research agent a question first."
              : "The agent reads only the facts that have a source, and says where each one comes from."}
      </p>
    </div>
  );
}

/** The posts to pick from, with a search box. At most 5 can be picked. */
export function PostPicker({
  picked,
  onToggle,
}: {
  picked: string[];
  onToggle: (id: string) => void;
}) {
  const [typed, setTyped] = useState("");
  const [search, setSearch] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setSearch(typed), 250);
    return () => clearTimeout(timer);
  }, [typed]);
  const list = useInfiniteQuery({
    queryKey: ["posts", "letter-picker", search],
    queryFn: ({ pageParam }) => postsApi.list({ tab: "all", search, cursor: pageParam }),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
  });
  const posts = (list.data?.pages.flatMap((page) => page.data) ?? []).filter(
    (post) => post.kind === "post",
  );
  const full = picked.length >= MAX_LETTER_POSTS;

  return (
    <fieldset className="mt-3 min-w-0">
      <legend className="mb-1 text-xs font-medium">Posts for the letter</legend>
      <label htmlFor="letter-search" className="sr-only">
        Search your posts
      </label>
      <input
        id="letter-search"
        type="search"
        value={typed}
        placeholder="Search your posts"
        onChange={(event) => setTyped(event.target.value)}
        className={FIELD}
      />
      <p role="status" className="mt-1 text-xs text-muted">
        {pickedLabel(picked.length)}
        {full ? " That is the most." : ""}
      </p>
      {list.isPending ? <p className="mt-2 text-[13px] text-muted">Loading posts…</p> : null}
      {list.isError ? (
        <Problem>
          {problemText(list.error)}{" "}
          <button type="button" onClick={() => list.refetch()} className="underline">
            Try again
          </button>
        </Problem>
      ) : null}
      {list.isSuccess && posts.length === 0 ? (
        <p className="mt-2 text-[13px] text-muted">
          {search === ""
            ? "You have no posts yet. Write a post first, then come back."
            : "No post matches this search."}
        </p>
      ) : null}
      {posts.length > 0 ? (
        <ul className="mt-2 divide-y divide-subtle rounded-lg border border-subtle">
          {posts.map((post) => {
            const on = picked.includes(post.id);
            return (
              <li key={post.id}>
                <label className="flex cursor-pointer items-center gap-3 px-3 py-2 hover:bg-hover">
                  <input
                    type="checkbox"
                    checked={on}
                    disabled={!on && full}
                    onChange={() => onToggle(post.id)}
                  />
                  <span className="min-w-0 flex-1 overflow-hidden text-ellipsis whitespace-nowrap text-[13px] font-medium">
                    {post.title}
                  </span>
                  <StatusChip post={post} />
                  <span className="hidden text-xs text-muted sm:inline">{dateLabel(post)}</span>
                </label>
              </li>
            );
          })}
        </ul>
      ) : null}
      {list.hasNextPage ? (
        <button
          type="button"
          disabled={list.isFetchingNextPage}
          onClick={() => list.fetchNextPage()}
          className={`${SECONDARY_BUTTON} mt-2`}
        >
          Show more posts
        </button>
      ) : null}
    </fieldset>
  );
}

export function Earlier({
  onOpen,
  openId,
}: {
  onOpen: (draft: LetterDraft) => void;
  openId: string | null;
}) {
  const list = useInfiniteQuery({
    queryKey: ["newsletter-drafts"],
    queryFn: ({ pageParam }) => newsletterWritingApi.list(pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
  const items = list.data?.pages.flatMap((page) => page.items) ?? [];

  return (
    <section aria-labelledby="earlier-letters">
      <h2 id="earlier-letters" className="text-[13px] font-medium text-muted">
        Earlier letters
      </h2>
      {list.isPending ? <p className="mt-2 text-[13px] text-muted">Loading letters…</p> : null}
      {list.isError ? (
        <Problem>
          {problemText(list.error)}{" "}
          <button type="button" onClick={() => list.refetch()} className="underline">
            Try again
          </button>
        </Problem>
      ) : null}
      {list.isSuccess && items.length === 0 ? (
        <p className="mt-2 text-[13px] text-muted">
          No letters yet. Pick some posts above and the first letter will show here.
        </p>
      ) : null}
      {items.length > 0 ? (
        <ul className="mt-2 divide-y divide-subtle rounded-lg border border-subtle bg-raised">
          {items.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                onClick={() => onOpen(item)}
                aria-current={item.id === openId ? "true" : undefined}
                className="block w-full px-3 py-2 text-left hover:bg-hover"
              >
                <span className="block text-[13px] font-medium">
                  {item.title || "Untitled letter"}
                </span>
                <span className="block text-xs text-muted">{letterDate(item.createdAt)}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {list.hasNextPage ? (
        <button
          type="button"
          disabled={list.isFetchingNextPage}
          onClick={() => list.fetchNextPage()}
          className={`${SECONDARY_BUTTON} mt-2`}
        >
          Show more
        </button>
      ) : null}
    </section>
  );
}

/** Letters deleted in the last 30 days, with a button to bring each one back with its draft post. */
export function RecentlyDeletedLetters() {
  const client = useQueryClient();
  const list = useInfiniteQuery({
    queryKey: ["newsletter-trash"],
    queryFn: ({ pageParam }) => newsletterWritingApi.trash(pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
  const restore = useMutation({
    mutationFn: async (id: string) => {
      try {
        await newsletterWritingApi.restore(id);
      } catch (problem) {
        // A letter that is no longer in the trash is only shown again on the next load.
        if (!(problem instanceof ApiProblem && problem.code === "not_found")) throw problem;
      }
    },
    onSuccess: () => {
      client.invalidateQueries({ queryKey: ["newsletter-trash"] });
      client.invalidateQueries({ queryKey: ["newsletter-drafts"] });
      client.invalidateQueries({ queryKey: ["posts"] });
    },
  });
  const items: DeletedLetter[] = list.data?.pages.flatMap((page) => page.items) ?? [];

  return (
    <section aria-labelledby="deleted-letters">
      <h2 id="deleted-letters" className="text-[13px] font-medium text-muted">
        Recently deleted letters
      </h2>
      <p className="mt-1 text-xs text-muted">
        A deleted letter stays here for 30 days with its draft post. You can bring both back until
        then.
      </p>
      {list.isPending ? <p className="mt-2 text-[13px] text-muted">Loading…</p> : null}
      {list.isError ? (
        <Problem>
          {problemText(list.error)}{" "}
          <button type="button" onClick={() => list.refetch()} className="underline">
            Try again
          </button>
        </Problem>
      ) : null}
      {list.isSuccess && items.length === 0 ? (
        <p className="mt-2 text-[13px] text-muted">No deleted letters.</p>
      ) : null}
      {items.length > 0 ? (
        <EmptyTrash
          what="letters"
          empty={() => newsletterWritingApi.emptyTrash()}
          onEmptied={() => {
            client.invalidateQueries({ queryKey: ["newsletter-trash"] });
            client.invalidateQueries({ queryKey: ["posts"] });
          }}
        />
      ) : null}
      {items.length > 0 ? (
        <ul className="mt-2 divide-y divide-subtle rounded-lg border border-subtle bg-raised">
          {items.map((item) => (
            <li key={item.id} className="flex items-start justify-between gap-3 px-3 py-2">
              <span className="min-w-0">
                <span className="block text-[13px] font-medium">
                  {item.title || "Untitled letter"}
                </span>
                <span className="block text-xs text-muted">
                  Deleted {letterDate(item.deletedAt)}. Deleted for good on{" "}
                  {letterDate(item.purgeAt)}.
                </span>
              </span>
              <span className="flex shrink-0 flex-wrap items-start justify-end gap-2">
                <button
                  type="button"
                  disabled={restore.isPending}
                  onClick={() => restore.mutate(item.id)}
                  aria-label={`Restore the letter: ${item.title || "Untitled letter"}`}
                  className={SECONDARY_BUTTON}
                >
                  <RotateCcw size={14} aria-hidden />
                  Restore
                </button>
                <DeleteForGood
                  name={item.title || "Untitled letter"}
                  remove={() => newsletterWritingApi.purge(item.id)}
                  onRemoved={() => {
                    client.invalidateQueries({ queryKey: ["newsletter-trash"] });
                    client.invalidateQueries({ queryKey: ["posts"] });
                  }}
                />
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      {restore.isError ? <Problem>{problemText(restore.error)}</Problem> : null}
      {list.hasNextPage ? (
        <button
          type="button"
          disabled={list.isFetchingNextPage}
          onClick={() => list.fetchNextPage()}
          className={`${SECONDARY_BUTTON} mt-2`}
        >
          Show more
        </button>
      ) : null}
    </section>
  );
}

/** Newsletter writing: pick posts, get a letter as a draft, copy a subject line. The agent never sends. */
export function NewsletterWriting() {
  const client = useQueryClient();
  const [picked, setPicked] = useState<string[]>([]);
  const [note, setNote] = useState("");
  const [pack, setPack] = useState("");
  const [shown, setShown] = useState<LetterDraft | null>(null);
  // Kept until a run works, so a second click after a lost connection costs nothing.
  const attempt = useRef<{ signature: string; key: string } | null>(null);

  const write = useMutation({
    mutationFn: () => {
      attempt.current = nextAttempt(attempt.current, picked, note, () => crypto.randomUUID(), pack);
      return newsletterWritingApi.ask(picked, cleanNote(note), attempt.current.key, pack);
    },
    onSuccess: (draft) => {
      attempt.current = null;
      setShown(draft);
      setPicked([]);
      setNote("");
      setPack("");
      client.invalidateQueries({ queryKey: ["newsletter-drafts"] });
      client.invalidateQueries({ queryKey: ["posts"] });
    },
  });

  const valid = canWrite(picked, note);
  const length = cleanNote(note).length;

  function submit(event: FormEvent) {
    event.preventDefault();
    if (valid && !write.isPending) write.mutate();
  }

  return (
    <div className="px-(--page-pad-x) py-(--page-pad-y)">
      <Link to="/agents" className="inline-flex items-center gap-1 text-[13px] text-accent-ink">
        <ArrowLeft size={14} aria-hidden />
        Agents
      </Link>
      <h1 className="mt-2 text-2xl leading-8 font-semibold tracking-[-0.01em]">
        Newsletter writing
      </h1>
      <p className="mt-1 max-w-xl text-[13px] text-muted">
        Pick up to {MAX_LETTER_POSTS} posts and the Newsletter writing agent writes a letter from
        them as a draft, with subject lines and preview texts. It only reads what is already in
        AltPress: your posts and, if you pick one, a research pack. It never sends, publishes or
        deletes anything. You edit the draft and send it yourself.
      </p>

      <div className="mt-4 grid grid-cols-1 gap-4">
        <section aria-labelledby="write-title" className={CARD}>
          <h2 id="write-title" className="text-base font-semibold">
            Write a letter
          </h2>
          <form onSubmit={submit}>
            <PostPicker
              picked={picked}
              onToggle={(id) => setPicked((now) => togglePost(now, id))}
            />
            <PackPicker value={pack} onChange={setPack} />
            <label htmlFor="letter-note" className="mt-3 mb-1 block text-xs font-medium">
              A note for the agent (optional)
            </label>
            <textarea
              id="letter-note"
              rows={2}
              value={note}
              maxLength={NOTE_MAX * 2}
              aria-describedby="letter-note-help"
              aria-invalid={length > NOTE_MAX}
              onChange={(event) => setNote(event.target.value)}
              className={TEXTAREA}
            />
            <p
              id="letter-note-help"
              className={`mt-1 text-xs ${length > NOTE_MAX ? "text-danger-ink" : "text-muted"}`}
            >
              {length > NOTE_MAX
                ? `This is ${length - NOTE_MAX} characters too long.`
                : `For example: open with the budget story. Up to ${NOTE_MAX} characters.`}
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <button type="submit" disabled={!valid || write.isPending} className={MAIN_BUTTON}>
                {write.isPending ? (
                  <Loader size={14} aria-hidden className="animate-spin" />
                ) : (
                  <Sparkles size={14} aria-hidden />
                )}
                {write.isPending ? "Writing" : "Write the letter"}
              </button>
              {write.isPending ? (
                <p role="status" className="text-[13px] text-muted">
                  Reading your posts and writing. This can take up to half a minute. Please stay on
                  this page.
                </p>
              ) : null}
            </div>
          </form>
          {write.isError ? <Problem>{problemText(write.error)}</Problem> : null}
        </section>

        {shown ? <DraftView draft={shown} /> : null}
        {shown ? <DeleteLetter draft={shown} onDeleted={() => setShown(null)} /> : null}

        <Earlier onOpen={setShown} openId={shown?.id ?? null} />
        <RecentlyDeletedLetters />
      </div>
    </div>
  );
}
