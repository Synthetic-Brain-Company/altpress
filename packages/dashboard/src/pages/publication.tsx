import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, TriangleAlert, X } from "lucide-react";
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

const FIELD =
  "h-9 w-full rounded-md border border-control bg-raised px-2 text-base text-ink placeholder:text-placeholder md:text-[13px]";
const MAIN_BUTTON =
  "flex h-9 items-center rounded-md bg-accent px-4 text-[13px] font-medium text-on-accent hover:bg-accent-hover disabled:opacity-50";
const PLAIN_BUTTON =
  "flex h-9 items-center rounded-md border border-control bg-raised px-3 text-[13px] font-medium text-ink hover:bg-hover disabled:opacity-50";
const ICON_BUTTON =
  "flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-muted hover:bg-hover hover:text-ink disabled:opacity-40";
const MAX_NAME = 80;

function problemText(error: unknown): string {
  return error instanceof ApiProblem
    ? error.message
    : "Something went wrong. Reload the page and try again.";
}

function Problem({ children }: { children: React.ReactNode }) {
  return (
    <p
      role="alert"
      className="rounded-md border border-danger-border bg-danger-tint px-2 py-1.5 text-xs text-danger-ink"
    >
      {children}
    </p>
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

  if (saved.isPending) return <p className="text-[13px] text-muted">Loading the name…</p>;
  if (saved.isError) {
    return (
      <Problem>
        {problemText(saved.error)}{" "}
        <button type="button" onClick={() => saved.refetch()} className="underline">
          Try again
        </button>
      </Problem>
    );
  }
  const trimmed = name.trim();
  const canSave = trimmed !== "" && trimmed !== saved.data && !save.isPending;

  function submit(event: FormEvent) {
    event.preventDefault();
    if (canSave) save.mutate(trimmed);
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <div>
        <label htmlFor="publication-name" className="mb-1 block text-xs font-medium">
          Publication name
        </label>
        <input
          id="publication-name"
          className={FIELD}
          value={name}
          maxLength={MAX_NAME}
          onChange={(event) => {
            save.reset();
            setName(event.target.value);
          }}
        />
        <p className="mt-1 text-xs text-muted">
          Readers see it in the header of your site, and in the emails you send.
        </p>
      </div>
      {save.isError ? <Problem>{problemText(save.error)}</Problem> : null}
      {save.isSuccess ? (
        <p role="status" className="text-xs text-success-ink">
          Name saved. Reload this page to see it in the side menu.
        </p>
      ) : null}
      <button type="submit" disabled={!canSave} className={PLAIN_BUTTON}>
        {save.isPending ? "Saving…" : "Save name"}
      </button>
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

  if (saved.isPending) return <p className="text-[13px] text-muted">Loading the menu…</p>;
  if (saved.isError || !saved.data) {
    return (
      <Problem>
        {problemText(saved.error)}{" "}
        <button type="button" onClick={() => saved.refetch()} className="underline">
          Try again
        </button>
      </Problem>
    );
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
    <form onSubmit={submit} className="space-y-3">
      <p className="text-[13px] text-muted">
        Home and Search are always in the header. You can add up to {MAX_MENU_ITEMS} of your
        published pages after them.
      </p>

      {items.length === 0 ? (
        <p className="rounded-md border border-subtle bg-raised px-3 py-2 text-[13px] text-muted">
          {pages.length === 0
            ? "You have no published pages yet. Make a page from the Posts list and publish it, then add it here."
            : "No pages in the menu yet. Choose a page below."}
        </p>
      ) : (
        <ol className="space-y-2">
          {items.map((item, index) => (
            <li key={item.slug} className="flex items-center gap-1">
              <input
                aria-label={`Link ${index + 1} name`}
                className={FIELD}
                value={item.label}
                maxLength={MAX_MENU_LABEL + 10}
                onChange={(event) => change(renameItem(items, index, event.target.value))}
              />
              <span className="hidden w-32 shrink-0 overflow-hidden text-ellipsis whitespace-nowrap text-xs text-muted md:block">
                /{item.slug}
              </span>
              <button
                type="button"
                className={ICON_BUTTON}
                aria-label={`Move ${item.label || "link"} up`}
                disabled={index === 0}
                onClick={() => change(moveItem(items, index, "up"))}
              >
                <ArrowUp size={14} aria-hidden />
              </button>
              <button
                type="button"
                className={ICON_BUTTON}
                aria-label={`Move ${item.label || "link"} down`}
                disabled={index === items.length - 1}
                onClick={() => change(moveItem(items, index, "down"))}
              >
                <ArrowDown size={14} aria-hidden />
              </button>
              <button
                type="button"
                className={ICON_BUTTON}
                aria-label={`Remove ${item.label || "link"}`}
                onClick={() => change(removeItem(items, index))}
              >
                <X size={14} aria-hidden />
              </button>
            </li>
          ))}
        </ol>
      )}

      {hidden.length > 0 ? (
        <p className="flex items-start gap-2 text-xs text-ink">
          <TriangleAlert size={14} aria-hidden className="mt-0.5 shrink-0" />
          <span>
            {one ? "A page in this menu is" : "Some pages in this menu are"} not published now, so
            readers do not see {one ? "its link" : "those links"}. Publish {one ? "it" : "them"}{" "}
            again, or remove {one ? "it" : "them"}.
          </span>
        </p>
      ) : null}

      {choices.length > 0 && !full ? (
        <div className="flex items-end gap-2">
          <div className="flex-1">
            <label htmlFor="menu-page" className="mb-1 block text-xs font-medium">
              Add a page
            </label>
            <select
              id="menu-page"
              className={FIELD}
              value={choice}
              onChange={(event) => setChoice(event.target.value)}
            >
              <option value="">Choose a page</option>
              {choices.map((page) => (
                <option key={page.slug} value={page.slug}>
                  {page.title}
                </option>
              ))}
            </select>
          </div>
          <button type="button" className={PLAIN_BUTTON} disabled={choice === ""} onClick={add}>
            Add to menu
          </button>
        </div>
      ) : null}
      {full ? (
        <p className="text-xs text-muted">The menu is full. Remove a link to add another.</p>
      ) : null}

      <p className="text-xs text-muted">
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
      {newPage.isError ? <Problem>Could not start a page. Try again.</Problem> : null}

      {problem ? <Problem>{problem}</Problem> : null}
      {save.isError ? <Problem>{problemText(save.error)}</Problem> : null}
      {save.isSuccess ? (
        <p role="status" className="text-xs text-success-ink">
          Menu saved. Readers see it on the next page they open.
        </p>
      ) : null}
      <button type="submit" disabled={!canSave} className={MAIN_BUTTON}>
        {save.isPending ? "Saving…" : "Save menu"}
      </button>
    </form>
  );
}

/**
 * Settings > Publication (D-168). The name of the publication and the menu of the public site:
 * which published pages (About, Contact) sit in the header after Home and Search. Owner only.
 */
export function PublicationPage() {
  return (
    <div className="max-w-2xl space-y-8">
      <div>
        <h2 className="text-lg font-semibold">Publication</h2>
        <p className="mt-1 text-[13px] text-muted">The name and the menu of your public site.</p>
      </div>
      <section aria-labelledby="name-title">
        <h3 id="name-title" className="mb-3 text-[15px] font-semibold">
          Name
        </h3>
        <NameCard />
      </section>
      <section aria-labelledby="menu-title">
        <h3 id="menu-title" className="mb-3 text-[15px] font-semibold">
          Menu
        </h3>
        <MenuCard />
      </section>
    </div>
  );
}
