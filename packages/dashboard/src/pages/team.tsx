import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Trash2 } from "lucide-react";
import { type FormEvent, useState } from "react";
import { ApiProblem } from "../lib/settings-api";
import {
  canAdd,
  cleanName,
  ROLES,
  roleLabel,
  type TeamMember,
  type TeamRole,
  teamApi,
} from "../lib/team";

const FIELD =
  "h-9 w-full rounded-md border border-control bg-raised px-2 text-base text-ink placeholder:text-placeholder md:text-[13px]";
const SECONDARY_BUTTON =
  "flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-control bg-raised px-3 text-[13px] font-medium text-ink hover:bg-hover disabled:opacity-70";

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

function AddForm({ onDone }: { onDone: () => void }) {
  const client = useQueryClient();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<TeamRole>("author");
  const add = useMutation({
    mutationFn: () => teamApi.add({ name: cleanName(name), email: email.trim(), role }),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ["team"] });
      onDone();
    },
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!add.isPending && canAdd(name, email)) add.mutate();
  }

  return (
    <form onSubmit={submit} className="mt-4 rounded-lg border border-subtle bg-raised p-4 shadow-1">
      <h2 className="text-base font-semibold">Add a person</h2>
      <p className="mt-0.5 text-xs text-muted">
        They sign in with a link sent to this address. Connect email sending first, so the link can
        reach them.
      </p>
      <div className="mt-3">
        <label htmlFor="team-name" className="mb-1 block text-xs font-medium">
          Name
        </label>
        <input
          id="team-name"
          value={name}
          maxLength={100}
          required
          onChange={(event) => setName(event.target.value)}
          className={FIELD}
        />
      </div>
      <div className="mt-3">
        <label htmlFor="team-email" className="mb-1 block text-xs font-medium">
          Email address
        </label>
        <input
          id="team-email"
          type="email"
          value={email}
          required
          onChange={(event) => setEmail(event.target.value)}
          className={FIELD}
        />
      </div>
      <fieldset className="mt-3">
        <legend className="mb-1 text-xs font-medium">Role</legend>
        {ROLES.map((item) => (
          <label key={item.id} className="flex items-start gap-2 py-1 text-[13px]">
            <input
              type="radio"
              name="team-role"
              checked={role === item.id}
              onChange={() => setRole(item.id)}
              className="mt-0.5 size-4 accent-[var(--accent)]"
            />
            <span>
              {item.label}
              <span className="block text-xs text-muted">{item.detail}</span>
            </span>
          </label>
        ))}
      </fieldset>
      {add.isError ? <Problem>{problemText(add.error)}</Problem> : null}
      <div className="mt-4 flex gap-2">
        <button
          type="submit"
          disabled={add.isPending || !canAdd(name, email)}
          className="flex h-9 items-center rounded-md bg-accent px-4 text-[13px] font-medium text-on-accent hover:bg-accent-hover disabled:opacity-50"
        >
          {add.isPending ? "Adding…" : "Add person"}
        </button>
        <button type="button" onClick={onDone} className={SECONDARY_BUTTON}>
          Cancel
        </button>
      </div>
    </form>
  );
}

function Row({ member }: { member: TeamMember }) {
  const client = useQueryClient();
  const [removing, setRemoving] = useState(false);
  const refresh = () => client.invalidateQueries({ queryKey: ["team"] });
  const change = useMutation({
    mutationFn: (role: TeamRole) => teamApi.changeRole(member.id, role),
    onSuccess: refresh,
  });
  const remove = useMutation({
    mutationFn: () => teamApi.remove(member.id),
    onSuccess: async () => {
      setRemoving(false);
      await refresh();
    },
  });
  const isOwner = member.role === "owner";

  return (
    <tr className="border-b border-subtle align-top last:border-0">
      <td className="py-2 pr-3">
        <p className="font-medium">{member.name}</p>
        <p className="text-xs text-muted">{member.email}</p>
      </td>
      <td className="py-2 pr-3">
        {isOwner ? (
          <span>{roleLabel(member.role)}</span>
        ) : (
          <>
            <label htmlFor={`role-${member.id}`} className="sr-only">
              Role of {member.name}
            </label>
            <select
              id={`role-${member.id}`}
              value={member.role}
              disabled={change.isPending}
              onChange={(event) => change.mutate(event.target.value as TeamRole)}
              className="h-8 rounded-md border border-control bg-raised px-2 text-[13px] text-ink disabled:opacity-70"
            >
              {ROLES.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
            </select>
            {change.isError ? <Problem>{problemText(change.error)}</Problem> : null}
          </>
        )}
      </td>
      <td className="py-2 text-right">
        {isOwner ? null : removing ? (
          <div className="flex flex-col items-end gap-1">
            <p className="max-w-52 text-xs text-muted">
              {member.name} can no longer sign in. Their posts stay.
            </p>
            <div className="flex gap-1">
              <button
                type="button"
                disabled={remove.isPending}
                onClick={() => remove.mutate()}
                className="flex h-7 items-center rounded-md border border-danger-border bg-danger-tint px-2 text-xs font-medium text-danger-ink disabled:opacity-70"
              >
                {remove.isPending ? "Removing…" : "Remove person"}
              </button>
              <button
                type="button"
                onClick={() => setRemoving(false)}
                className="flex h-7 items-center rounded-md border border-control bg-raised px-2 text-xs"
              >
                Cancel
              </button>
            </div>
            {remove.isError ? <Problem>{problemText(remove.error)}</Problem> : null}
          </div>
        ) : (
          <button
            type="button"
            onClick={() => {
              remove.reset();
              setRemoving(true);
            }}
            className="inline-flex h-7 items-center gap-1 rounded-md px-2 text-xs text-muted hover:bg-hover hover:text-ink"
          >
            <Trash2 size={12} aria-hidden />
            Remove
            <span className="sr-only"> {member.name}</span>
          </button>
        )}
      </td>
    </tr>
  );
}

/** Settings > Team. The owner adds people, changes their role and removes them. */
export function Team() {
  const team = useQuery({ queryKey: ["team"], queryFn: teamApi.list });
  const [adding, setAdding] = useState(false);

  return (
    <div>
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl leading-8 font-semibold tracking-[-0.01em]">Team</h1>
          <p className="mt-1 text-[13px] text-muted">
            The people who write on this site. You are the only Owner.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setAdding(true)}
          disabled={adding}
          className="flex h-8 shrink-0 items-center gap-1.5 rounded-md bg-accent px-3 text-[13px] font-medium text-on-accent hover:bg-accent-hover disabled:opacity-50"
        >
          <Plus size={14} aria-hidden />
          Add person
        </button>
      </div>

      {adding ? <AddForm onDone={() => setAdding(false)} /> : null}

      <section className="mt-4 rounded-lg border border-subtle bg-raised p-4 shadow-1">
        {team.isPending ? <p className="text-[13px] text-muted">Loading the team…</p> : null}
        {team.isError ? (
          <Problem>
            {problemText(team.error)}{" "}
            <button type="button" onClick={() => team.refetch()} className="underline">
              Try again
            </button>
          </Problem>
        ) : null}
        {team.isSuccess ? (
          <table className="w-full text-left text-[13px]">
            <thead>
              <tr className="border-b border-subtle text-xs text-muted">
                <th scope="col" className="py-1.5 pr-3 font-medium">
                  Person
                </th>
                <th scope="col" className="py-1.5 pr-3 font-medium">
                  Role
                </th>
                <th scope="col" className="py-1.5 font-medium">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {team.data.map((member) => (
                <Row key={member.id} member={member} />
              ))}
            </tbody>
          </table>
        ) : null}
        <p className="mt-3 border-t border-subtle pt-3 text-xs text-muted">
          {ROLES.map((item) => `${item.label}: ${item.detail}`).join(" ")} A role change counts
          within a minute.
        </p>
      </section>
    </div>
  );
}
