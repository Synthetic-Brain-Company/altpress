import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
  ArrowLeft,
  CircleCheck,
  ExternalLink,
  Loader,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  TriangleAlert,
} from "lucide-react";
import { type FormEvent, useRef, useState } from "react";
import {
  canAsk,
  cleanQuestion,
  factSources,
  nextAttempt,
  type PackListItem,
  packDate,
  QUESTION_MAX,
  type ResearchPack,
  researchApi,
  safeHref,
  sourceHost,
  sourceName,
  type TrashItem,
} from "../lib/research";
import { ApiProblem } from "../lib/settings-api";
import { DeleteForGood } from "./delete-for-good";
import { EmptyTrash } from "./empty-trash";

const FIELD =
  "h-9 w-full rounded-md border border-control bg-raised px-2 text-base text-ink placeholder:text-placeholder md:text-[13px]";
const TEXTAREA =
  "w-full rounded-md border border-control bg-raised px-2 py-1.5 text-base text-ink placeholder:text-placeholder md:text-[13px]";
const SECONDARY_BUTTON =
  "flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-control bg-raised px-3 text-[13px] font-medium text-ink hover:bg-hover disabled:opacity-50";
const MAIN_BUTTON =
  "flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md bg-accent px-3 text-[13px] font-medium text-on-accent hover:bg-accent-hover disabled:opacity-50";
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

/** The Exa key. The owner saves it. An editor cannot read it, so for an editor the card is not shown. */
function KeyCard() {
  const client = useQueryClient();
  const status = useQuery({
    queryKey: ["search-key"],
    queryFn: researchApi.keyStatus,
    retry: false,
  });
  const [typed, setTyped] = useState("");
  const save = useMutation({
    mutationFn: (apiKey: string) => researchApi.saveKey(apiKey),
    onSuccess: (next) => {
      client.setQueryData(["search-key"], next);
      setTyped("");
    },
  });
  const remove = useMutation({
    mutationFn: researchApi.removeKey,
    onSuccess: () => client.setQueryData(["search-key"], { saved: false, lastFour: "" }),
  });

  // Only the owner may see this card. An editor who gets "not allowed" never sees it.
  if (status.isError && status.error instanceof ApiProblem && status.error.code === "not_allowed") {
    return null;
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!save.isPending && typed.trim() !== "") save.mutate(typed.trim());
  }

  return (
    <section aria-labelledby="exa-key" className={CARD}>
      <h2 id="exa-key" className="text-base font-semibold">
        Exa key
      </h2>
      <p className="mt-0.5 text-[13px] text-muted">
        The Research agent searches the web with Exa, using your own Exa account. Searches are paid
        to Exa, and they also count against the agent's monthly budget on the Agents page. The key
        is saved encrypted and is never shown again.
      </p>
      {status.isPending ? <p className="mt-3 text-[13px] text-muted">Checking the key…</p> : null}
      {status.isError ? (
        <Problem>
          {problemText(status.error)}{" "}
          <button type="button" onClick={() => status.refetch()} className="underline">
            Try again
          </button>
        </Problem>
      ) : null}
      {status.isSuccess ? (
        <>
          <p className="mt-3 flex items-center gap-1.5 text-[13px]">
            {status.data.saved ? (
              <>
                <CircleCheck size={14} aria-hidden className="text-success-ink" />
                Key saved. It ends in {status.data.lastFour}.
              </>
            ) : (
              <>
                <TriangleAlert size={14} aria-hidden />
                No key saved yet. The Research agent cannot search without one.
              </>
            )}
          </p>
          <form onSubmit={submit} className="mt-3 flex flex-wrap items-end gap-3">
            <div className="min-w-[16rem] flex-1">
              <label htmlFor="exa-key-input" className="mb-1 block text-xs font-medium">
                {status.data.saved ? "Replace the key" : "Exa API key"}
              </label>
              <input
                id="exa-key-input"
                type="password"
                autoComplete="off"
                spellCheck={false}
                value={typed}
                onChange={(event) => setTyped(event.target.value)}
                className={FIELD}
              />
            </div>
            <button
              type="submit"
              disabled={save.isPending || typed.trim() === ""}
              className={SECONDARY_BUTTON}
            >
              Save key
            </button>
            {status.data.saved ? (
              <button
                type="button"
                disabled={remove.isPending}
                onClick={() => remove.mutate()}
                className={SECONDARY_BUTTON}
              >
                Remove key
              </button>
            ) : null}
          </form>
          {save.isError ? <Problem>{problemText(save.error)}</Problem> : null}
          {remove.isError ? <Problem>{problemText(remove.error)}</Problem> : null}
        </>
      ) : null}
    </section>
  );
}

/** One source number as a link. It opens the page in a new tab. */
function SourceLinks({ pack, numbers }: { pack: ResearchPack; numbers: number[] }) {
  const sources = factSources({ text: "", sources: numbers }, pack.sources);
  return (
    <span className="ml-1 whitespace-nowrap">
      {sources.map((source) => {
        const href = safeHref(source.url);
        const label = `Source ${source.n}: ${sourceName(source)}`;
        return href === "" ? (
          <span key={source.n} className="mr-1 text-muted">
            [{source.n}]
          </span>
        ) : (
          <a
            key={source.n}
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={label}
            title={label}
            className="mr-1 text-accent-ink underline"
          >
            [{source.n}]
          </a>
        );
      })}
    </span>
  );
}

export function PackView({ pack }: { pack: ResearchPack }) {
  return (
    <section aria-labelledby="pack-title" className={`${CARD} border-l-4 border-l-agent-solid`}>
      <div className="flex items-start gap-3">
        <span
          className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-agent-solid text-on-agent"
          aria-hidden
        >
          <Sparkles size={14} />
        </span>
        <div>
          <h2 id="pack-title" className="text-base font-semibold">
            {pack.question}
          </h2>
          <p className="mt-0.5 text-xs text-muted">
            Research pack by the Research agent, {packDate(pack.createdAt)}. Check every claim
            before you use it.
          </p>
        </div>
      </div>

      <h3 className="mt-4 text-[13px] font-semibold">Summary</h3>
      <p className="mt-1 text-[13px]">{pack.summary}</p>

      <h3 className="mt-4 text-[13px] font-semibold">Key facts</h3>
      {pack.facts.length === 0 ? (
        <p className="mt-1 text-[13px] text-muted">No fact could be tied to a source.</p>
      ) : (
        <ul className="mt-1 list-disc space-y-1.5 pl-5 text-[13px]">
          {pack.facts.map((fact) => (
            <li key={fact.text}>
              {fact.text}
              <SourceLinks pack={pack} numbers={fact.sources} />
            </li>
          ))}
        </ul>
      )}

      {pack.unconfirmed.length > 0 ? (
        <>
          <h3 className="mt-4 flex items-center gap-1.5 text-[13px] font-semibold">
            <TriangleAlert size={14} aria-hidden />
            Could not confirm
          </h3>
          <p className="mt-0.5 text-xs text-muted">
            No source backs these claims. Do not use them without checking.
          </p>
          <ul className="mt-1 list-disc space-y-1.5 pl-5 text-[13px]">
            {pack.unconfirmed.map((claim) => (
              <li key={claim}>{claim}</li>
            ))}
          </ul>
        </>
      ) : null}

      <h3 className="mt-4 text-[13px] font-semibold">Sources</h3>
      <ol className="mt-1 space-y-1 text-[13px]">
        {pack.sources.map((source) => {
          const href = safeHref(source.url);
          return (
            <li key={source.n} className="flex flex-wrap items-baseline gap-x-2">
              <span className="text-muted">[{source.n}]</span>
              {href === "" ? (
                <span>{sourceName(source)}</span>
              ) : (
                <a
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-accent-ink underline"
                >
                  {sourceName(source)}
                  <ExternalLink size={12} aria-hidden />
                  <span className="sr-only">(opens in a new tab)</span>
                </a>
              )}
              <span className="text-xs text-muted">
                {sourceHost(source.url)}
                {source.publishedDate ? `, ${packDate(source.publishedDate)}` : ""}
              </span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/**
 * Deletes the open pack, after a second press. The pack goes to the trash for 30 days (D-122), and
 * the writer is asked once. A pack that is already gone counts as deleted. Words that were added to
 * a post stay in the post.
 */
export function DeletePack({
  pack,
  onDeleted,
  startConfirming = false,
}: {
  pack: ResearchPack;
  onDeleted: () => void;
  /** Tests start with the question showing. */
  startConfirming?: boolean;
}) {
  const client = useQueryClient();
  const [confirming, setConfirming] = useState(startConfirming);
  const remove = useMutation({
    mutationFn: async () => {
      try {
        await researchApi.remove(pack.id);
      } catch (problem) {
        if (!(problem instanceof ApiProblem && problem.code === "not_found")) throw problem;
      }
    },
    onSuccess: () => {
      client.removeQueries({ queryKey: ["research-pack", pack.id] });
      client.invalidateQueries({ queryKey: ["research-packs"] });
      client.invalidateQueries({ queryKey: ["research-trash"] });
      onDeleted();
    },
  });

  if (!confirming) {
    return (
      <div>
        <button type="button" onClick={() => setConfirming(true)} className={SECONDARY_BUTTON}>
          <Trash2 size={14} aria-hidden />
          Delete this pack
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
        Delete this pack? It goes to the trash for 30 days. After that it is deleted for good. Words
        you already added to a post stay in the post.
      </p>
      <div className="mt-2 flex gap-2">
        <button
          type="button"
          disabled={remove.isPending}
          onClick={() => remove.mutate()}
          className="flex h-8 items-center gap-1.5 rounded-md border border-danger-border bg-raised px-3 text-[13px] font-medium text-danger-ink disabled:opacity-70"
        >
          <Trash2 size={14} aria-hidden />
          {remove.isPending ? "Deleting…" : "Delete pack"}
        </button>
        <button type="button" onClick={() => setConfirming(false)} className={SECONDARY_BUTTON}>
          Keep pack
        </button>
      </div>
      {remove.isError ? <Problem>{problemText(remove.error)}</Problem> : null}
    </section>
  );
}

function Earlier({ onOpen, openId }: { onOpen: (id: string) => void; openId: string | null }) {
  const list = useInfiniteQuery({
    queryKey: ["research-packs"],
    queryFn: ({ pageParam }) => researchApi.list(pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
  const items: PackListItem[] = list.data?.pages.flatMap((page) => page.items) ?? [];

  return (
    <section aria-labelledby="earlier-packs">
      <h2 id="earlier-packs" className="text-[13px] font-medium text-muted">
        Earlier packs
      </h2>
      {list.isPending ? <p className="mt-2 text-[13px] text-muted">Loading packs…</p> : null}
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
          No packs yet. Ask a question above and the first pack will show here.
        </p>
      ) : null}
      {items.length > 0 ? (
        <ul className="mt-2 divide-y divide-subtle rounded-lg border border-subtle bg-raised">
          {items.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                onClick={() => onOpen(item.id)}
                aria-current={item.id === openId ? "true" : undefined}
                className="block w-full px-3 py-2 text-left hover:bg-hover"
              >
                <span className="block text-[13px] font-medium">{item.question}</span>
                <span className="block text-xs text-muted">{packDate(item.createdAt)}</span>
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

/** Packs deleted in the last 30 days, with a button to bring each one back. */
export function ResearchTrash() {
  const client = useQueryClient();
  const list = useInfiniteQuery({
    queryKey: ["research-trash"],
    queryFn: ({ pageParam }) => researchApi.trash(pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
  const restore = useMutation({
    mutationFn: async (id: string) => {
      try {
        await researchApi.restore(id);
      } catch (problem) {
        // A pack that is no longer in the trash is only shown again on the next load.
        if (!(problem instanceof ApiProblem && problem.code === "not_found")) throw problem;
      }
    },
    onSuccess: () => {
      client.invalidateQueries({ queryKey: ["research-trash"] });
      client.invalidateQueries({ queryKey: ["research-packs"] });
    },
  });
  const items: TrashItem[] = list.data?.pages.flatMap((page) => page.items) ?? [];

  return (
    <section aria-labelledby="deleted-packs">
      <h2 id="deleted-packs" className="text-[13px] font-medium text-muted">
        Recently deleted
      </h2>
      <p className="mt-1 text-xs text-muted">
        A deleted pack stays here for 30 days. You can bring it back until then.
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
        <p className="mt-2 text-[13px] text-muted">No deleted packs.</p>
      ) : null}
      {items.length > 0 ? (
        <EmptyTrash
          what="packs"
          empty={() => researchApi.emptyTrash()}
          onEmptied={() => client.invalidateQueries({ queryKey: ["research-trash"] })}
        />
      ) : null}
      {items.length > 0 ? (
        <ul className="mt-2 divide-y divide-subtle rounded-lg border border-subtle bg-raised">
          {items.map((item) => (
            <li key={item.id} className="flex items-start justify-between gap-3 px-3 py-2">
              <span className="min-w-0">
                <span className="block text-[13px] font-medium">{item.question}</span>
                <span className="block text-xs text-muted">
                  Deleted {packDate(item.deletedAt)}. Deleted for good on {packDate(item.purgeAt)}.
                </span>
              </span>
              <span className="flex shrink-0 flex-wrap items-start justify-end gap-2">
                <button
                  type="button"
                  disabled={restore.isPending}
                  onClick={() => restore.mutate(item.id)}
                  aria-label={`Restore the pack: ${item.question}`}
                  className={SECONDARY_BUTTON}
                >
                  <RotateCcw size={14} aria-hidden />
                  Restore
                </button>
                <DeleteForGood
                  name={item.question}
                  remove={() => researchApi.purge(item.id)}
                  onRemoved={() => client.invalidateQueries({ queryKey: ["research-trash"] })}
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

/** Research: ask a question, read the pack, open an earlier one. The agent only reads. */
export function Research() {
  const client = useQueryClient();
  const [question, setQuestion] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [shown, setShown] = useState<ResearchPack | null>(null);
  // Kept until a run works, so a second click after a lost connection costs nothing.
  const attempt = useRef<{ question: string; key: string } | null>(null);

  const ask = useMutation({
    mutationFn: () => {
      attempt.current = nextAttempt(attempt.current, question, () => crypto.randomUUID());
      return researchApi.ask(attempt.current.question, attempt.current.key);
    },
    onSuccess: (pack) => {
      attempt.current = null;
      setShown(pack);
      setOpenId(pack.id);
      setQuestion("");
      client.invalidateQueries({ queryKey: ["research-packs"] });
    },
  });
  const open = useMutation({
    mutationFn: (id: string) => researchApi.get(id),
    onSuccess: (pack) => {
      setShown(pack);
      setOpenId(pack.id);
    },
  });

  const valid = canAsk(question);
  const length = cleanQuestion(question).length;

  function submit(event: FormEvent) {
    event.preventDefault();
    if (valid && !ask.isPending) ask.mutate();
  }

  return (
    <div className="px-(--page-pad-x) py-(--page-pad-y)">
      <Link to="/agents" className="inline-flex items-center gap-1 text-[13px] text-accent-ink">
        <ArrowLeft size={14} aria-hidden />
        Agents
      </Link>
      <h1 className="mt-2 text-2xl leading-8 font-semibold tracking-[-0.01em]">Research</h1>
      <p className="mt-1 max-w-xl text-[13px] text-muted">
        Ask a question and the Research agent reads web pages and writes a short pack. Every fact
        has a link. It only reads. It never publishes, sends or deletes anything.
      </p>

      <div className="mt-4 grid grid-cols-1 gap-4">
        <KeyCard />

        <section aria-labelledby="ask-title" className={CARD}>
          <h2 id="ask-title" className="text-base font-semibold">
            Ask a question
          </h2>
          <form onSubmit={submit} className="mt-3">
            <label htmlFor="research-question" className="mb-1 block text-xs font-medium">
              Your question
            </label>
            <textarea
              id="research-question"
              rows={3}
              value={question}
              maxLength={QUESTION_MAX * 2}
              aria-describedby="research-help"
              aria-invalid={length > QUESTION_MAX}
              onChange={(event) => setQuestion(event.target.value)}
              className={TEXTAREA}
            />
            <p
              id="research-help"
              className={`mt-1 text-xs ${length > QUESTION_MAX ? "text-danger-ink" : "text-muted"}`}
            >
              {length > QUESTION_MAX
                ? `This is ${length - QUESTION_MAX} characters too long.`
                : `Use 3 to ${QUESTION_MAX} characters. Ask about one story at a time.`}
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <button type="submit" disabled={!valid || ask.isPending} className={MAIN_BUTTON}>
                {ask.isPending ? (
                  <Loader size={14} aria-hidden className="animate-spin" />
                ) : (
                  <Search size={14} aria-hidden />
                )}
                {ask.isPending ? "Researching" : "Run research"}
              </button>
              {ask.isPending ? (
                <p role="status" className="text-[13px] text-muted">
                  Searching and reading pages. This can take up to half a minute. Please stay on
                  this page.
                </p>
              ) : null}
            </div>
          </form>
          {ask.isError ? <Problem>{problemText(ask.error)}</Problem> : null}
        </section>

        {open.isPending ? <p className="text-[13px] text-muted">Opening the pack…</p> : null}
        {open.isError ? <Problem>{problemText(open.error)}</Problem> : null}
        {shown ? <PackView pack={shown} /> : null}
        {shown ? (
          <DeletePack
            pack={shown}
            onDeleted={() => {
              setShown(null);
              setOpenId(null);
            }}
          />
        ) : null}

        <Earlier onOpen={(id) => open.mutate(id)} openId={openId} />
        <ResearchTrash />
      </div>
    </div>
  );
}
