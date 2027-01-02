import {
  Alert,
  Button,
  Card,
  CardHeader,
  Field,
  IconButton,
  InlineError,
  Input,
  SectionHeader,
  Select,
  Skeleton,
} from "@altpress/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, X } from "lucide-react";
import { type FormEvent, useEffect, useState } from "react";
import { ApiProblem, settingsApi } from "../lib/settings-api";
import {
  addItem,
  availablePages,
  hiddenItems,
  MAX_MENU_ITEMS,
  MAX_MENU_LABEL,
  type MenuItem,
  menuApi,
  menuChanged,
  menuProblem,
  moveItem,
  removeItem,
  renameItem,
} from "../lib/site-menu";
import { useNewPage } from "../lib/use-new-post";

const MAX_NAME = 80;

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

function NameCard() {
  const client = useQueryClient();
  const saved = useQuery({
    queryKey: ["settings", "publication-name"],
    queryFn: async () => (await settingsApi.setup()).name,
  });
  const [name, setName] = useState("");
  useEffect(() => {
    if (saved.data !== undefined) setName(saved.data);
  }, [saved.data]);
  const save = useMutation({
    mutationFn: (value: string) => settingsApi.saveSiteName(value),
    onSuccess: () => client.invalidateQueries({ queryKey: ["settings", "publication-name"] }),
  });

  if (saved.isPending) {
    return (
      <>
        <p className="sr-only">Loading the name…</p>
        <Skeleton rows={1} />
      </>
    );
  }
  if (saved.isError) return <LoadProblem error={saved.error} retry={() => saved.refetch()} />;
  const trimmed = name.trim();
  const canSave = trimmed !== "" && trimmed !== saved.data && !save.isPending;

  function submit(event: FormEvent) {
    event.preventDefault();
    if (canSave) save.mutate(trimmed);
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <Field
        label="Publication name"
        htmlFor="publication-name"
        help="Readers see it in the header of your site, and in the emails you send."
      >
        <Input
          id="publication-name"
          value={name}
          maxLength={MAX_NAME}
          onChange={(event) => {
            save.reset();
            setName(event.target.value);
          }}
        />
      </Field>
      {save.isError ? <InlineError>{problemText(save.error)}</InlineError> : null}
      {save.isSuccess ? (
        <Alert kind="success">Name saved. Reload this page to see it in the side menu.</Alert>
      ) : null}
      <div className="flex justify-end">
        <Button type="submit" disabled={!canSave}>
          {save.isPending ? "Saving…" : "Save name"}
        </Button>
      </div>
    </form>
  );
}

function MenuCard() {
  const client = useQueryClient();
  const saved = useQuery({ queryKey: ["settings", "menu"], queryFn: menuApi.get });
  const [items, setItems] = useState<MenuItem[]>([]);
  const [choice, setChoice] = useState("");
  const newPage = useNewPage();
  useEffect(() => {
    if (saved.data) setItems(saved.data.items);
  }, [saved.data]);
  const save = useMutation({
    mutationFn: (next: MenuItem[]) =>
      menuApi.save(next.map((item) => ({ ...item, label: item.label.trim() }))),
    onSuccess: (menu) => client.setQueryData(["settings", "menu"], menu),
  });

  if (saved.isPending) {
    return (
      <>
        <p className="sr-only">Loading the menu…</p>
        <Skeleton rows={2} />
      </>
    );
  }
  if (saved.isError || !saved.data) {
    return <LoadProblem error={saved.error} retry={() => saved.refetch()} />;
  }

  const { pages } = saved.data;
  const change = (next: MenuItem[]) => {
    save.reset();
    setItems(next);
  };
  const problem = menuProblem(items);
  const dirty = menuChanged(saved.data.items, items);
  const canSave = dirty && problem === null && !save.isPending;
  const choices = availablePages(items, pages);
  const hidden = hiddenItems(items, pages);
  const full = items.length >= MAX_MENU_ITEMS;
  const one = hidden.length === 1;

  function submit(event: FormEvent) {
    event.preventDefault();
    if (canSave) save.mutate(items);
  }

  function add() {
    const page = pages.find((entry) => entry.slug === choice);
    if (!page) return;
    change(addItem(items, page));
    setChoice("");
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <p className="text-body-sm text-muted">
        Home and Search are always in the header. You can add up to {MAX_MENU_ITEMS} of your
        published pages after them.
      </p>

      {items.length === 0 ? (
        <p className="rounded-md border border-subtle bg-raised px-4 py-3 text-body-sm text-muted">
          {pages.length === 0
            ? "You have no published pages yet. Make a page from the Posts list and publish it, then add it here."
            : "No pages in the menu yet. Choose a page below."}
        </p>
      ) : (
        <ol className="flex flex-col gap-2">
          {items.map((item, index) => (
            <li key={item.slug} className="flex items-center gap-1">
              <Input
                aria-label={`Link ${index + 1} name`}
                value={item.label}
                maxLength={MAX_MENU_LABEL + 10}
                onChange={(event) => change(renameItem(items, index, event.target.value))}
              />
              <span className="hidden w-32 shrink-0 overflow-hidden text-caption text-ellipsis whitespace-nowrap text-muted md:block">
                /{item.slug}
              </span>
              <IconButton
                label={`Move ${item.label || "link"} up`}
                icon={ArrowUp}
                disabled={index === 0}
                onClick={() => change(moveItem(items, index, "up"))}
              />
              <IconButton
                label={`Move ${item.label || "link"} down`}
                icon={ArrowDown}
                disabled={index === items.length - 1}
                onClick={() => change(moveItem(items, index, "down"))}
              />
              <IconButton
                label={`Remove ${item.label || "link"}`}
                icon={X}
                onClick={() => change(removeItem(items, index))}
              />
            </li>
          ))}
        </ol>
      )}

      {hidden.length > 0 ? (
        <Alert kind="warning">
          {one ? "A page in this menu is" : "Some pages in this menu are"} not published now, so
          readers do not see {one ? "its link" : "those links"}. Publish {one ? "it" : "them"}{" "}
          again, or remove {one ? "it" : "them"}.
        </Alert>
      ) : null}

      {choices.length > 0 && !full ? (
        <div className="flex items-end gap-2">
          <div className="flex-1">
            <Field label="Add a page" htmlFor="menu-page">
              <Select
                id="menu-page"
                value={choice}
                onChange={(event) => setChoice(event.target.value)}
              >
                <option value="">Choose a page</option>
                {choices.map((page) => (
                  <option key={page.slug} value={page.slug}>
                    {page.title}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <Button disabled={choice === ""} onClick={add}>
            Add to menu
          </Button>
        </div>
      ) : null}
      {full ? (
        <p className="text-caption text-muted">The menu is full. Remove a link to add another.</p>
      ) : null}

      <p className="text-caption text-muted">
        Need a new page, such as About or Contact?{" "}
        <button
          type="button"
          disabled={newPage.isPending}
          onClick={() => newPage.mutate()}
          className="text-accent-ink underline disabled:opacity-50"
        >
          Start a page
        </button>{" "}
        It opens in the editor. Publish it, then come back and add it here.
      </p>
      {newPage.isError ? <InlineError>Could not start a page. Try again.</InlineError> : null}

      {problem ? <InlineError>{problem}</InlineError> : null}
      {save.isError ? <InlineError>{problemText(save.error)}</InlineError> : null}
      {save.isSuccess ? (
        <Alert kind="success">Menu saved. Readers see it on the next page they open.</Alert>
      ) : null}
      <div className="flex justify-end">
        <Button type="submit" kind="primary" disabled={!canSave}>
          {save.isPending ? "Saving…" : "Save menu"}
        </Button>
      </div>
    </form>
  );
}

/**
 * Settings > Publication (D-168). The name of the publication and the menu of the public site:
 * which published pages (About, Contact) sit in the header after Home and Search. Owner only.
 */
export function PublicationPage() {
  return (
    <div className="flex flex-col gap-6">
      <SectionHeader title="Publication" description="The name and the menu of your public site." />
      <section aria-labelledby="name-title">
        <Card>
          <CardHeader id="name-title" title="Name" />
          <NameCard />
        </Card>
      </section>
      <section aria-labelledby="menu-title">
        <Card>
          <CardHeader id="menu-title" title="Menu" />
          <MenuCard />
        </Card>
      </section>
    </div>
  );
}
