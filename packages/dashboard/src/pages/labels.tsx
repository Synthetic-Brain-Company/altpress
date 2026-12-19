import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil, Trash2 } from "lucide-react";
import { type FormEvent, useState } from "react";
import { authClient } from "../lib/auth-client";
import {
  canManageLabels,
  checkRename,
  deleteWarning,
  type Label,
  type LabelKind,
  labelAddress,
  labelsApi,
  MAX_LABEL_LENGTH,
} from "../lib/labels";
import { ApiProblem } from "../lib/settings-api";
import { slugOf } from "../lib/tags";

const FIELD =
  "h-8 w-full rounded-md border border-control bg-raised px-2 text-base text-ink placeholder:text-placeholder md:text-[13px]";
const QUIET_BUTTON =
  "inline-flex h-7 items-center gap-1 rounded-md px-2 text-xs text-muted hover:bg-hover hover:text-ink";
const ONE_LINE = "overflow-hidden text-ellipsis whitespace-nowrap";

const queryKey = (kind: LabelKind) => [kind === "tag" ? "tags" : "categories"];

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

function Row({ kind, label, mayManage }: { kind: LabelKind; label: Label; mayManage: boolean }) {
  const client = useQueryClient();
  const api = labelsApi(kind);
  const [mode, setMode] = useState<"view" | "rename" | "delete">("view");
  const [typed, setTyped] = useState(label.name);
  const refresh = () => client.invalidateQueries({ queryKey: queryKey(kind) });
  const rename = useMutation({
    mutationFn: (name: string) => api.rename(label.id, name),
    onSuccess: async () => {
      setMode("view");
      await refresh();
    },
  });
  const remove = useMutation({
    mutationFn: () => api.remove(label.id),
    onSuccess: refresh,
  });
  const check = checkRename(kind, label, typed);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (check.ok && !rename.isPending) rename.mutate(check.name);
  }

  return (
    <li className="border-b border-subtle py-2 last:border-0">
      {mode === "rename" ? (
        <form onSubmit={submit}>
          <label htmlFor={`rename-${label.id}`} className="mb-1 block text-xs font-medium">
            New name for “{label.name}”
          </label>
          <div className="flex gap-2">
            <input
              id={`rename-${label.id}`}
              value={typed}
              maxLength={MAX_LABEL_LENGTH + 20}
              onChange={(event) => {
                setTyped(event.target.value);
                // An old answer from the server is about the old text.
                if (rename.isError) rename.reset();
              }}
              className={FIELD}
            />
            <button
              type="submit"
              disabled={!check.ok || rename.isPending}
              className="flex h-8 shrink-0 items-center rounded-md bg-accent px-3 text-[13px] font-medium text-on-accent hover:bg-accent-hover disabled:opacity-50"
            >
              {rename.isPending ? "Saving…" : "Save name"}
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("view");
                rename.reset();
              }}
              className="flex h-8 shrink-0 items-center rounded-md border border-control bg-raised px-3 text-[13px] hover:bg-hover"
            >
              Cancel
            </button>
          </div>
          {!check.ok && check.problem ? <Problem>{check.problem}</Problem> : null}
          {check.ok && check.addressChanges ? (
            <p className="mt-1 text-xs text-muted">
              The page moves to {labelAddress(kind, slugOf(check.name))}. The old address sends
              readers to the new one.
            </p>
          ) : null}
          {rename.isError ? <Problem>{problemText(rename.error)}</Problem> : null}
        </form>
      ) : (
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className={`${ONE_LINE} font-medium`}>{label.name}</p>
            <p className={`${ONE_LINE} text-xs text-muted`}>
              {labelAddress(kind, label.slug)} ·{" "}
              {label.postCount === 1 ? "1 post" : `${label.postCount} posts`}
            </p>
          </div>
          {mayManage && mode === "view" ? (
            <div className="flex shrink-0 gap-1">
              <button
                type="button"
                onClick={() => {
                  setTyped(label.name);
                  rename.reset();
                  setMode("rename");
                }}
                className={QUIET_BUTTON}
              >
                <Pencil size={12} aria-hidden />
                Rename
                <span className="sr-only"> {label.name}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  remove.reset();
                  setMode("delete");
                }}
                className={QUIET_BUTTON}
              >
                <Trash2 size={12} aria-hidden />
                Delete
                <span className="sr-only"> {label.name}</span>
              </button>
            </div>
          ) : null}
        </div>
      )}
      {mode === "delete" ? (
        <div className="mt-2 rounded-md border border-subtle bg-sunken p-2">
          <p className="text-xs">{deleteWarning(kind, label)}</p>
          <div className="mt-2 flex gap-1">
            <button
              type="button"
              disabled={remove.isPending}
              onClick={() => remove.mutate()}
              className="flex h-7 items-center rounded-md border border-danger-border bg-danger-tint px-2 text-xs font-medium text-danger-ink disabled:opacity-70"
            >
              {remove.isPending ? "Deleting…" : `Delete ${kind}`}
            </button>
            <button
              type="button"
              onClick={() => setMode("view")}
              className="flex h-7 items-center rounded-md border border-control bg-raised px-2 text-xs"
            >
              Cancel
            </button>
          </div>
          {remove.isError ? <Problem>{problemText(remove.error)}</Problem> : null}
        </div>
      ) : null}
    </li>
  );
}

function Section({ kind, mayManage }: { kind: LabelKind; mayManage: boolean }) {
  const title = kind === "tag" ? "Tags" : "Categories";
  const list = useQuery({ queryKey: queryKey(kind), queryFn: labelsApi(kind).list });
  return (
    <section
      aria-labelledby={`labels-${kind}`}
      className="mt-4 rounded-lg border border-subtle bg-raised p-4 shadow-1"
    >
      <h2 id={`labels-${kind}`} className="text-base font-semibold">
        {title}
      </h2>
      {list.isPending ? (
        <p className="mt-2 text-[13px] text-muted">Loading the {title.toLowerCase()}…</p>
      ) : null}
      {list.isError ? (
        <Problem>
          {problemText(list.error)}{" "}
          <button type="button" onClick={() => list.refetch()} className="underline">
            Try again
          </button>
        </Problem>
      ) : null}
      {list.isSuccess && list.data.length === 0 ? (
        <p className="mt-2 text-[13px] text-muted">
          {kind === "tag"
            ? "No tags yet. Add tags to a post in its Settings, and they show up here."
            : "No categories yet. Add one to a post in its Settings, and it shows up here."}
        </p>
      ) : null}
      {list.isSuccess && list.data.length > 0 ? (
        <ul className="mt-2 text-[13px]">
          {list.data.map((label) => (
            <Row key={label.id} kind={kind} label={label} mayManage={mayManage} />
          ))}
        </ul>
      ) : null}
    </section>
  );
}

/** Settings > Tags and categories. Owner and Editor rename or delete. Everyone on the staff reads. */
export function Labels() {
  const session = useQuery({
    queryKey: ["session"],
    queryFn: async () => (await authClient().getSession()).data,
  });
  const mayManage = canManageLabels((session.data?.user as { role?: unknown } | undefined)?.role);
  return (
    <div>
      <h1 className="text-2xl leading-8 font-semibold tracking-[-0.01em]">Tags and categories</h1>
      <p className="mt-1 text-[13px] text-muted">
        The labels on your posts. {mayManage ? "" : "Only an Owner or an Editor can change them. "}
        Deleting one never deletes a post.
      </p>
      <Section kind="category" mayManage={mayManage} />
      <Section kind="tag" mayManage={mayManage} />
    </div>
  );
}
