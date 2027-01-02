import {
  Alert,
  Button,
  Card,
  CardHeader,
  Field,
  InlineError,
  Input,
  SectionHeader,
  Skeleton,
} from "@altpress/ui";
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

const queryKey = (kind: LabelKind) => [kind === "tag" ? "tags" : "categories"];

function problemText(error: unknown): string {
  return error instanceof ApiProblem
    ? error.message
    : "Something went wrong. Reload the page and try again.";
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
    <li className="border-b border-subtle py-3 first:pt-0 last:border-0 last:pb-0">
      {mode === "rename" ? (
        <form onSubmit={submit} className="flex flex-col gap-2">
          <Field label={`New name for “${label.name}”`} htmlFor={`rename-${label.id}`}>
            <div className="flex gap-2">
              <Input
                id={`rename-${label.id}`}
                value={typed}
                maxLength={MAX_LABEL_LENGTH + 20}
                onChange={(event) => {
                  setTyped(event.target.value);
                  // An old answer from the server is about the old text.
                  if (rename.isError) rename.reset();
                }}
              />
              <Button type="submit" kind="primary" disabled={!check.ok || rename.isPending}>
                {rename.isPending ? "Saving…" : "Save name"}
              </Button>
              <Button
                onClick={() => {
                  setMode("view");
                  rename.reset();
                }}
              >
                Cancel
              </Button>
            </div>
          </Field>
          {!check.ok && check.problem ? <InlineError>{check.problem}</InlineError> : null}
          {check.ok && check.addressChanges ? (
            <p className="text-caption text-muted">
              The page moves to {labelAddress(kind, slugOf(check.name))}. The old address sends
              readers to the new one.
            </p>
          ) : null}
          {rename.isError ? <InlineError>{problemText(rename.error)}</InlineError> : null}
        </form>
      ) : (
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate font-medium">{label.name}</p>
            <p className="truncate text-body-sm text-muted">
              {labelAddress(kind, label.slug)} ·{" "}
              {label.postCount === 1 ? "1 post" : `${label.postCount} posts`}
            </p>
          </div>
          {mayManage && mode === "view" ? (
            <div className="flex shrink-0 gap-1">
              <Button
                size="sm"
                kind="ghost"
                icon={Pencil}
                onClick={() => {
                  setTyped(label.name);
                  rename.reset();
                  setMode("rename");
                }}
              >
                Rename
                <span className="sr-only"> {label.name}</span>
              </Button>
              <Button
                size="sm"
                kind="ghost"
                icon={Trash2}
                onClick={() => {
                  remove.reset();
                  setMode("delete");
                }}
              >
                Delete
                <span className="sr-only"> {label.name}</span>
              </Button>
            </div>
          ) : null}
        </div>
      )}
      {mode === "delete" ? (
        <div className="mt-2 flex flex-col gap-2 rounded-md border border-subtle bg-sunken p-3">
          <p className="text-body-sm">{deleteWarning(kind, label)}</p>
          <div className="flex gap-2">
            <Button
              size="sm"
              kind="danger"
              disabled={remove.isPending}
              onClick={() => remove.mutate()}
            >
              {remove.isPending ? "Deleting…" : `Delete ${kind}`}
            </Button>
            <Button size="sm" onClick={() => setMode("view")}>
              Cancel
            </Button>
          </div>
          {remove.isError ? <InlineError>{problemText(remove.error)}</InlineError> : null}
        </div>
      ) : null}
    </li>
  );
}

function Section({ kind, mayManage }: { kind: LabelKind; mayManage: boolean }) {
  const title = kind === "tag" ? "Tags" : "Categories";
  const list = useQuery({ queryKey: queryKey(kind), queryFn: labelsApi(kind).list });
  return (
    <section aria-labelledby={`labels-${kind}`}>
      <Card>
        <CardHeader id={`labels-${kind}`} title={title} />
        {list.isPending ? (
          <>
            <p className="sr-only">Loading the {title.toLowerCase()}…</p>
            <Skeleton rows={2} />
          </>
        ) : null}
        {list.isError ? (
          <Alert
            kind="danger"
            actions={
              <Button size="sm" onClick={() => list.refetch()}>
                Try again
              </Button>
            }
          >
            {problemText(list.error)}
          </Alert>
        ) : null}
        {list.isSuccess && list.data.length === 0 ? (
          <p className="text-body-sm text-muted">
            {kind === "tag"
              ? "No tags yet. Add tags to a post in its Settings, and they show up here."
              : "No categories yet. Add one to a post in its Settings, and it shows up here."}
          </p>
        ) : null}
        {list.isSuccess && list.data.length > 0 ? (
          <ul className="text-body">
            {list.data.map((label) => (
              <Row key={label.id} kind={kind} label={label} mayManage={mayManage} />
            ))}
          </ul>
        ) : null}
      </Card>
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
    <div className="flex flex-col gap-6">
      <SectionHeader
        title="Tags and categories"
        description={`The labels on your posts. ${
          mayManage ? "" : "Only an Owner or an Editor can change them. "
        }Deleting one never deletes a post.`}
      />
      <Section kind="category" mayManage={mayManage} />
      <Section kind="tag" mayManage={mayManage} />
    </div>
  );
}
