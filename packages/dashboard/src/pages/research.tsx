import {
  Alert,
  Button,
  Card,
  CardHeader,
  Field,
  InlineError,
  Input,
  Page,
  PageHeader,
  SectionHeader,
  Skeleton,
  Textarea,
} from "@altpress/ui";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
  ArrowLeft,
  CircleCheck,
  ExternalLink,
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
    <section aria-labelledby="exa-key">
      <Card agent>
        <CardHeader
          id="exa-key"
          as="h2"
          title="Exa key"
          note="The Research agent searches the web with Exa, using your own Exa account. Searches are paid to Exa, and they also count against the agent's monthly budget on the Agents page. The key is saved encrypted and is never shown again."
        />
        {status.isPending ? <p className="text-body-sm text-muted">Checking the key…</p> : null}
        {status.isError ? (
          <LoadProblem error={status.error} retry={() => status.refetch()} />
        ) : null}
        {status.isSuccess ? (
          <>
            <p className="flex items-center gap-2 text-body-sm">
              {status.data.saved ? (
                <>
                  <CircleCheck size={16} aria-hidden className="text-success-ink" />
                  Key saved. It ends in {status.data.lastFour}.
                </>
              ) : (
                <>
                  <TriangleAlert size={16} aria-hidden />
                  No key saved yet. The Research agent cannot search without one.
                </>
              )}
            </p>
            <form onSubmit={submit} className="mt-4 flex flex-wrap items-end gap-3">
              <div className="min-w-64 flex-1">
                <Field
                  label={status.data.saved ? "Replace the key" : "Exa API key"}
                  htmlFor="exa-key-input"
                >
                  <Input
                    id="exa-key-input"
                    type="password"
                    autoComplete="off"
                    spellCheck={false}
                    value={typed}
                    onChange={(event) => setTyped(event.target.value)}
                  />
                </Field>
              </div>
              <Button type="submit" disabled={save.isPending || typed.trim() === ""}>
                Save key
              </Button>
              {status.data.saved ? (
                <Button disabled={remove.isPending} onClick={() => remove.mutate()}>
                  Remove key
                </Button>
              ) : null}
            </form>
            {save.isError ? (
              <div className="mt-2">
                <InlineError>{problemText(save.error)}</InlineError>
              </div>
            ) : null}
            {remove.isError ? (
              <div className="mt-2">
                <InlineError>{problemText(remove.error)}</InlineError>
              </div>
            ) : null}
          </>
        ) : null}
      </Card>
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
    <section aria-labelledby="pack-title">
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
              id="pack-title"
              as="h2"
              title={pack.question}
              note={`Research pack by the Research agent, ${packDate(pack.createdAt)}. Check every claim before you use it.`}
            />
          </div>
        </div>

        <h3 className="mt-4 text-body font-semibold">Summary</h3>
        <p className="mt-1 text-body">{pack.summary}</p>

        <h3 className="mt-4 text-body font-semibold">Key facts</h3>
        {pack.facts.length === 0 ? (
          <p className="mt-1 text-body text-muted">No fact could be tied to a source.</p>
        ) : (
          <ul className="mt-1 list-disc space-y-2 pl-5 text-body">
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
            <h3 className="mt-4 flex items-center gap-2 text-body font-semibold">
              <TriangleAlert size={16} aria-hidden />
              Could not confirm
            </h3>
            <p className="mt-1 text-caption text-muted">
              No source backs these claims. Do not use them without checking.
            </p>
            <ul className="mt-1 list-disc space-y-2 pl-5 text-body">
              {pack.unconfirmed.map((claim) => (
                <li key={claim}>{claim}</li>
              ))}
            </ul>
          </>
        ) : null}

        <h3 className="mt-4 text-body font-semibold">Sources</h3>
        <ol className="mt-1 space-y-1 text-body">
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
                <span className="text-caption text-muted">
                  {sourceHost(source.url)}
                  {source.publishedDate ? `, ${packDate(source.publishedDate)}` : ""}
                </span>
              </li>
            );
          })}
        </ol>
      </Card>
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
        <Button icon={Trash2} onClick={() => setConfirming(true)}>
          Delete this pack
        </Button>
      </div>
    );
  }
  return (
    <section aria-label="Confirm delete">
      <Alert kind="danger" role="status">
        <p>
          Delete this pack? It goes to the trash for 30 days. After that it is deleted for good.
          Words you already added to a post stay in the post.
        </p>
        <div className="mt-3 flex gap-2">
          <Button
            kind="danger"
            size="sm"
            icon={Trash2}
            disabled={remove.isPending}
            onClick={() => remove.mutate()}
          >
            {remove.isPending ? "Deleting…" : "Delete pack"}
          </Button>
          <Button size="sm" onClick={() => setConfirming(false)}>
            Keep pack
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
      <SectionHeader id="earlier-packs" title="Earlier packs" />
      {list.isPending ? (
        <>
          <p role="status" className="sr-only">
            Loading packs…
          </p>
          <Skeleton rows={3} />
        </>
      ) : null}
      {list.isError ? <LoadProblem error={list.error} retry={() => list.refetch()} /> : null}
      {list.isSuccess && items.length === 0 ? (
        <p className="text-body-sm text-muted">
          No packs yet. Ask a question above and the first pack will show here.
        </p>
      ) : null}
      {items.length > 0 ? (
        <Card padding="none">
          <ul className="divide-y divide-subtle">
            {items.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => onOpen(item.id)}
                  aria-current={item.id === openId ? "true" : undefined}
                  className="block w-full px-4 py-3 text-left hover:bg-hover"
                >
                  <span className="block text-body font-medium">{item.question}</span>
                  <span className="block text-caption text-muted">{packDate(item.createdAt)}</span>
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
      <SectionHeader
        id="deleted-packs"
        title="Recently deleted"
        description="A deleted pack stays here for 30 days. You can bring it back until then."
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
        <p className="text-body-sm text-muted">No deleted packs.</p>
      ) : null}
      {items.length > 0 ? (
        <EmptyTrash
          what="packs"
          empty={() => researchApi.emptyTrash()}
          onEmptied={() => client.invalidateQueries({ queryKey: ["research-trash"] })}
        />
      ) : null}
      {items.length > 0 ? (
        <div className="mt-3">
          <Card padding="none">
            <ul className="divide-y divide-subtle">
              {items.map((item) => (
                <li key={item.id} className="flex items-start justify-between gap-3 px-4 py-3">
                  <span className="min-w-0">
                    <span className="block text-body font-medium">{item.question}</span>
                    <span className="block text-caption text-muted">
                      Deleted {packDate(item.deletedAt)}. Deleted for good on{" "}
                      {packDate(item.purgeAt)}.
                    </span>
                  </span>
                  <span className="flex shrink-0 flex-wrap items-start justify-end gap-2">
                    <Button
                      size="sm"
                      icon={RotateCcw}
                      disabled={restore.isPending}
                      onClick={() => restore.mutate(item.id)}
                      aria-label={`Restore the pack: ${item.question}`}
                    >
                      Restore
                    </Button>
                    <DeleteForGood
                      name={item.question}
                      remove={() => researchApi.purge(item.id)}
                      onRemoved={() => client.invalidateQueries({ queryKey: ["research-trash"] })}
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
    <Page>
      <PageHeader
        title="Research"
        back={
          <Link to="/agents" className="inline-flex items-center gap-1.5 underline">
            <ArrowLeft size={14} aria-hidden />
            Agents
          </Link>
        }
        description="Ask a question and the Research agent reads web pages and writes a short pack. Every fact has a link. It only reads. It never publishes, sends or deletes anything."
      />

      <div className="grid grid-cols-1 gap-4">
        <KeyCard />

        <section aria-labelledby="ask-title">
          <Card agent>
            <CardHeader id="ask-title" as="h2" title="Ask a question" />
            <form onSubmit={submit} className="flex flex-col gap-4">
              <Field
                label="Your question"
                htmlFor="research-question"
                help={`Use 3 to ${QUESTION_MAX} characters. Ask about one story at a time.`}
                error={
                  length > QUESTION_MAX
                    ? `This is ${length - QUESTION_MAX} characters too long.`
                    : undefined
                }
              >
                <Textarea
                  id="research-question"
                  rows={3}
                  value={question}
                  maxLength={QUESTION_MAX * 2}
                  aria-invalid={length > QUESTION_MAX}
                  onChange={(event) => setQuestion(event.target.value)}
                />
              </Field>
              <div className="flex flex-wrap items-center gap-3">
                <Button
                  type="submit"
                  kind="primary"
                  icon={Search}
                  busy={ask.isPending}
                  disabled={!valid}
                >
                  {ask.isPending ? "Researching" : "Run research"}
                </Button>
                {ask.isPending ? (
                  <p role="status" className="text-body-sm text-muted">
                    Searching and reading pages. This can take up to half a minute. Please stay on
                    this page.
                  </p>
                ) : null}
              </div>
            </form>
            {ask.isError ? (
              <div className="mt-2">
                <InlineError>{problemText(ask.error)}</InlineError>
              </div>
            ) : null}
          </Card>
        </section>

        {open.isPending ? <p className="text-body-sm text-muted">Opening the pack…</p> : null}
        {open.isError ? <InlineError>{problemText(open.error)}</InlineError> : null}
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
    </Page>
  );
}
