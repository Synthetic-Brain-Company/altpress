import {
  Alert,
  Button,
  buttonClass,
  Card,
  CardHeader,
  Checkbox,
  Field,
  InlineError,
  Page,
  PageHeader,
  SearchInput,
  SectionHeader,
  Select,
  Skeleton,
  Textarea,
} from "@altpress/ui";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ArrowLeft, Check, Copy, Pencil, RotateCcw, Sparkles, Trash2 } from "lucide-react";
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

function problemText(error: unknown): string {
  return error instanceof ApiProblem
    ? error.message
    : "Something went wrong. Reload the page and try again.";
}

/** A load that failed, with a way to try again. */
function LoadProblem({ error, retry }: { error: unknown; retry: () => void }) {
  return (
    <Alert
      kind="danger"
      actions={
        <Button size="sm" onClick={retry}>
          Try again
        </Button>
      }
    >
      {problemText(error)}
    </Alert>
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
    <li className="flex items-start justify-between gap-3 py-3">
      <span className="text-body text-ink">{text}</span>
      <span className="flex shrink-0 flex-col items-end gap-1">
        <span className="flex gap-2">
          <Button
            size="sm"
            icon={state === "copied" ? Check : Copy}
            onClick={copy}
            aria-label={label}
          >
            {state === "copied" ? "Copied" : "Copy"}
          </Button>
          <Button
            size="sm"
            icon={use === "used" ? Check : undefined}
            onClick={() => void useIt()}
            disabled={use === "saving"}
            aria-label={useLabel}
          >
            {use === "used" ? "In the email" : use === "saving" ? "Saving" : "Use in the email"}
          </Button>
        </span>
        {use === "failed" ? <InlineError>Could not save the line. Try again.</InlineError> : null}
        {state === "failed" ? (
          <InlineError>Could not copy. Select the words and copy them.</InlineError>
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
      <h3 id={id} className="text-body font-semibold text-ink">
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
    <section aria-labelledby="letter-title">
      <Card agent>
        <div className="flex items-start gap-3">
          <span
            className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-md bg-agent-solid text-on-agent"
            aria-hidden
          >
            <Sparkles size={16} />
          </span>
          <div className="min-w-0 flex-1">
            <CardHeader
              id="letter-title"
              as="h2"
              title={draft.title || "Untitled letter"}
              note={`Letter by the Newsletter writing agent, ${letterDate(draft.createdAt)}. It is a draft. Nothing was sent. Read it and change it before you use it.`}
            />
          </div>
        </div>
        {draft.note !== "" ? (
          <p className="text-caption text-muted">Your note: {draft.note}</p>
        ) : null}
        {draft.researchPackId !== "" ? (
          <p className="mt-1 text-caption text-muted">
            It also used a research pack. Check each fact in the letter against the pack.
          </p>
        ) : null}
        <div className="mt-3">
          <Link
            to="/posts/$id"
            params={{ id: draft.postId }}
            className={buttonClass({ size: "sm" })}
          >
            <Pencil size={16} aria-hidden />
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
        <p className="mt-3 text-caption text-muted">
          "Use in the email" puts the line in the draft. You can change it later in the post
          settings, under Email. The post title stays as it is.
        </p>
      </Card>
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
        <Button icon={Trash2} onClick={() => setConfirming(true)}>
          Delete this letter
        </Button>
      </div>
    );
  }
  return (
    <section aria-label="Confirm delete">
      <Alert kind="danger" role="status">
        <p>
          Delete this letter and its draft post? The draft post goes to the trash for 30 days. If
          you restore the post from the trash, the letter and its lines come back. After 30 days
          both are deleted for good.
        </p>
        <div className="mt-3 flex gap-2">
          <Button
            kind="danger"
            size="sm"
            icon={Trash2}
            disabled={remove.isPending}
            onClick={() => remove.mutate()}
          >
            {remove.isPending ? "Deleting…" : "Delete letter"}
          </Button>
          <Button size="sm" onClick={() => setConfirming(false)}>
            Keep letter
          </Button>
        </div>
        {remove.isError ? (
          <div className="mt-2">
            <InlineError>{problemText(remove.error)}</InlineError>
          </div>
        ) : null}
      </Alert>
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
    <Field
      label="A research pack (optional)"
      htmlFor="letter-pack"
      help={
        packs.isPending
          ? "Loading packs…"
          : packs.isError
            ? "The packs did not load. You can still write the letter without one."
            : items.length === 0
              ? "You have no research packs yet. Ask the Research agent a question first."
              : "The agent reads only the facts that have a source, and says where each one comes from."
      }
    >
      <Select
        id="letter-pack"
        value={known ? value : ""}
        disabled={packs.isPending || items.length === 0}
        onChange={(event) => onChange(event.target.value)}
      >
        <option value="">No research pack</option>
        {items.map((item) => (
          <option key={item.id} value={item.id}>
            {item.question} ({packDate(item.createdAt)})
          </option>
        ))}
      </Select>
    </Field>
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
    <fieldset className="min-w-0">
      <legend className="mb-2 text-body-sm font-medium">Posts for the letter</legend>
      <label htmlFor="letter-search" className="sr-only">
        Search your posts
      </label>
      <SearchInput
        id="letter-search"
        value={typed}
        placeholder="Search your posts"
        onChange={(event) => setTyped(event.target.value)}
      />
      <p role="status" className="mt-2 text-caption text-muted">
        {pickedLabel(picked.length)}
        {full ? " That is the most." : ""}
      </p>
      {list.isPending ? (
        <>
          <p role="status" className="sr-only">
            Loading posts…
          </p>
          <Skeleton rows={3} />
        </>
      ) : null}
      {list.isError ? (
        <div className="mt-2">
          <LoadProblem error={list.error} retry={() => list.refetch()} />
        </div>
      ) : null}
      {list.isSuccess && posts.length === 0 ? (
        <p className="mt-2 text-body-sm text-muted">
          {search === ""
            ? "You have no posts yet. Write a post first, then come back."
            : "No post matches this search."}
        </p>
      ) : null}
      {posts.length > 0 ? (
        <div className="mt-2">
          <Card padding="none">
            <ul className="divide-y divide-subtle">
              {posts.map((post) => {
                const on = picked.includes(post.id);
                return (
                  <li key={post.id}>
                    <label
                      htmlFor={`letter-post-${post.id}`}
                      className="flex cursor-pointer items-center gap-3 px-4 py-3 hover:bg-hover"
                    >
                      <Checkbox
                        id={`letter-post-${post.id}`}
                        checked={on}
                        disabled={!on && full}
                        onChange={() => onToggle(post.id)}
                      />
                      <span className="min-w-0 flex-1 overflow-hidden text-body font-medium text-ellipsis whitespace-nowrap">
                        {post.title}
                      </span>
                      <StatusChip post={post} />
                      <span className="hidden text-caption text-muted sm:inline">
                        {dateLabel(post)}
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
          </Card>
        </div>
      ) : null}
      {list.hasNextPage ? (
        <div className="mt-3">
          <Button size="sm" disabled={list.isFetchingNextPage} onClick={() => list.fetchNextPage()}>
            Show more posts
          </Button>
        </div>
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
      <SectionHeader id="earlier-letters" title="Earlier letters" />
      {list.isPending ? (
        <>
          <p role="status" className="sr-only">
            Loading letters…
          </p>
          <Skeleton rows={3} />
        </>
      ) : null}
      {list.isError ? <LoadProblem error={list.error} retry={() => list.refetch()} /> : null}
      {list.isSuccess && items.length === 0 ? (
        <p className="text-body-sm text-muted">
          No letters yet. Pick some posts above and the first letter will show here.
        </p>
      ) : null}
      {items.length > 0 ? (
        <Card padding="none">
          <ul className="divide-y divide-subtle">
            {items.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => onOpen(item)}
                  aria-current={item.id === openId ? "true" : undefined}
                  className="block w-full px-4 py-3 text-left hover:bg-hover"
                >
                  <span className="block text-body font-medium">
                    {item.title || "Untitled letter"}
                  </span>
                  <span className="block text-caption text-muted">
                    {letterDate(item.createdAt)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
      {list.hasNextPage ? (
        <div className="mt-3">
          <Button size="sm" disabled={list.isFetchingNextPage} onClick={() => list.fetchNextPage()}>
            Show more
          </Button>
        </div>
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
      <SectionHeader
        id="deleted-letters"
        title="Recently deleted letters"
        description="A deleted letter stays here for 30 days with its draft post. You can bring both back until then."
      />
      {list.isPending ? (
        <>
          <p role="status" className="sr-only">
            Loading…
          </p>
          <Skeleton rows={3} />
        </>
      ) : null}
      {list.isError ? <LoadProblem error={list.error} retry={() => list.refetch()} /> : null}
      {list.isSuccess && items.length === 0 ? (
        <p className="text-body-sm text-muted">No deleted letters.</p>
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
        <div className="mt-3">
          <Card padding="none">
            <ul className="divide-y divide-subtle">
              {items.map((item) => (
                <li key={item.id} className="flex items-start justify-between gap-3 px-4 py-3">
                  <span className="min-w-0">
                    <span className="block text-body font-medium">
                      {item.title || "Untitled letter"}
                    </span>
                    <span className="block text-caption text-muted">
                      Deleted {letterDate(item.deletedAt)}. Deleted for good on{" "}
                      {letterDate(item.purgeAt)}.
                    </span>
                  </span>
                  <span className="flex shrink-0 flex-wrap items-start justify-end gap-2">
                    <Button
                      size="sm"
                      icon={RotateCcw}
                      disabled={restore.isPending}
                      onClick={() => restore.mutate(item.id)}
                      aria-label={`Restore the letter: ${item.title || "Untitled letter"}`}
                    >
                      Restore
                    </Button>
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
          </Card>
        </div>
      ) : null}
      {restore.isError ? (
        <div className="mt-2">
          <InlineError>{problemText(restore.error)}</InlineError>
        </div>
      ) : null}
      {list.hasNextPage ? (
        <div className="mt-3">
          <Button size="sm" disabled={list.isFetchingNextPage} onClick={() => list.fetchNextPage()}>
            Show more
          </Button>
        </div>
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
    <Page>
      <PageHeader
        title="Newsletter writing"
        back={
          <Link to="/agents" className="inline-flex items-center gap-1.5 underline">
            <ArrowLeft size={14} aria-hidden />
            Agents
          </Link>
        }
        description={`Pick up to ${MAX_LETTER_POSTS} posts and the Newsletter writing agent writes a letter from them as a draft, with subject lines and preview texts. It only reads what is already in AltPress: your posts and, if you pick one, a research pack. It never sends, publishes or deletes anything. You edit the draft and send it yourself.`}
      />

      <div className="grid grid-cols-1 gap-4">
        <section aria-labelledby="write-title">
          <Card agent>
            <CardHeader id="write-title" as="h2" title="Write a letter" />
            <form onSubmit={submit} className="flex flex-col gap-4">
              <PostPicker
                picked={picked}
                onToggle={(id) => setPicked((now) => togglePost(now, id))}
              />
              <PackPicker value={pack} onChange={setPack} />
              <Field
                label="A note for the agent (optional)"
                htmlFor="letter-note"
                help={`For example: open with the budget story. Up to ${NOTE_MAX} characters.`}
                error={
                  length > NOTE_MAX
                    ? `This is ${length - NOTE_MAX} characters too long.`
                    : undefined
                }
              >
                <Textarea
                  id="letter-note"
                  rows={2}
                  value={note}
                  maxLength={NOTE_MAX * 2}
                  aria-invalid={length > NOTE_MAX}
                  onChange={(event) => setNote(event.target.value)}
                />
              </Field>
              <div className="flex flex-wrap items-center gap-3">
                <Button
                  type="submit"
                  kind="primary"
                  icon={Sparkles}
                  busy={write.isPending}
                  disabled={!valid}
                >
                  {write.isPending ? "Writing" : "Write the letter"}
                </Button>
                {write.isPending ? (
                  <p role="status" className="text-body-sm text-muted">
                    Reading your posts and writing. This can take up to half a minute. Please stay
                    on this page.
                  </p>
                ) : null}
              </div>
            </form>
            {write.isError ? (
              <div className="mt-2">
                <InlineError>{problemText(write.error)}</InlineError>
              </div>
            ) : null}
          </Card>
        </section>

        {shown ? <DraftView draft={shown} /> : null}
        {shown ? <DeleteLetter draft={shown} onDeleted={() => setShown(null)} /> : null}

        <Earlier onOpen={setShown} openId={shown?.id ?? null} />
        <RecentlyDeletedLetters />
      </div>
    </Page>
  );
}
