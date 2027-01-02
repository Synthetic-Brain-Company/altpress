import {
  Alert,
  Button,
  Card,
  CardHeader,
  DataTable,
  Field,
  InlineError,
  Input,
  SectionHeader,
  Select,
  Skeleton,
} from "@altpress/ui";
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

function problemText(error: unknown): string {
  return error instanceof ApiProblem
    ? error.message
    : "Something went wrong. Reload the page and try again.";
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
    <Card>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <CardHeader
          title="Add a person"
          note="They sign in with a link sent to this address. Connect email sending first, so the link can reach them."
        />
        <Field label="Name" htmlFor="team-name">
          <Input
            id="team-name"
            value={name}
            maxLength={100}
            required
            onChange={(event) => setName(event.target.value)}
          />
        </Field>
        <Field label="Email address" htmlFor="team-email">
          <Input
            id="team-email"
            type="email"
            value={email}
            required
            onChange={(event) => setEmail(event.target.value)}
          />
        </Field>
        <fieldset>
          <legend className="mb-2 text-body-sm font-medium">Role</legend>
          {ROLES.map((item) => (
            <label key={item.id} className="flex items-start gap-2 py-1 text-body">
              <input
                type="radio"
                name="team-role"
                checked={role === item.id}
                onChange={() => setRole(item.id)}
                className="mt-1 size-4 accent-accent"
              />
              <span>
                {item.label}
                <span className="block text-body-sm text-muted">{item.detail}</span>
              </span>
            </label>
          ))}
        </fieldset>
        {add.isError ? <InlineError>{problemText(add.error)}</InlineError> : null}
        <div className="flex justify-end gap-2">
          <Button onClick={onDone}>Cancel</Button>
          <Button type="submit" kind="primary" disabled={add.isPending || !canAdd(name, email)}>
            {add.isPending ? "Adding…" : "Add person"}
          </Button>
        </div>
      </form>
    </Card>
  );
}

/** The role of one person: a fixed word for the Owner, a list for everyone else. */
function RoleCell({ member }: { member: TeamMember }) {
  const client = useQueryClient();
  const change = useMutation({
    mutationFn: (role: TeamRole) => teamApi.changeRole(member.id, role),
    onSuccess: () => client.invalidateQueries({ queryKey: ["team"] }),
  });
  if (member.role === "owner") return <span>{roleLabel(member.role)}</span>;
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={`role-${member.id}`} className="sr-only">
        Role of {member.name}
      </label>
      <Select
        id={`role-${member.id}`}
        value={member.role}
        disabled={change.isPending}
        onChange={(event) => change.mutate(event.target.value as TeamRole)}
      >
        {ROLES.map((item) => (
          <option key={item.id} value={item.id}>
            {item.label}
          </option>
        ))}
      </Select>
      {change.isError ? <InlineError>{problemText(change.error)}</InlineError> : null}
    </div>
  );
}

/** Remove one person, after a short question. The Owner has no button. */
function RemoveCell({ member }: { member: TeamMember }) {
  const client = useQueryClient();
  const [removing, setRemoving] = useState(false);
  const remove = useMutation({
    mutationFn: () => teamApi.remove(member.id),
    onSuccess: async () => {
      setRemoving(false);
      await client.invalidateQueries({ queryKey: ["team"] });
    },
  });
  if (member.role === "owner") return null;

  if (removing) {
    return (
      <div className="flex flex-col items-end gap-2">
        <p className="max-w-52 text-body-sm text-muted">
          {member.name} can no longer sign in. Their posts stay.
        </p>
        <div className="flex gap-2">
          <Button
            size="sm"
            kind="danger"
            disabled={remove.isPending}
            onClick={() => remove.mutate()}
          >
            {remove.isPending ? "Removing…" : "Remove person"}
          </Button>
          <Button size="sm" onClick={() => setRemoving(false)}>
            Cancel
          </Button>
        </div>
        {remove.isError ? <InlineError>{problemText(remove.error)}</InlineError> : null}
      </div>
    );
  }
  return (
    <Button
      size="sm"
      kind="ghost"
      icon={Trash2}
      onClick={() => {
        remove.reset();
        setRemoving(true);
      }}
    >
      Remove
      <span className="sr-only"> {member.name}</span>
    </Button>
  );
}

/** Settings > Team. The owner adds people, changes their role and removes them. */
export function Team() {
  const team = useQuery({ queryKey: ["team"], queryFn: teamApi.list });
  const [adding, setAdding] = useState(false);

  return (
    <div className="flex flex-col gap-6">
      <SectionHeader
        title="Team"
        description="The people who write on this site. You are the only Owner."
        actions={
          <Button kind="primary" icon={Plus} onClick={() => setAdding(true)} disabled={adding}>
            Add person
          </Button>
        }
      />

      {adding ? <AddForm onDone={() => setAdding(false)} /> : null}

      {team.isPending ? (
        <>
          <p className="sr-only">Loading the team…</p>
          <Skeleton rows={3} />
        </>
      ) : null}
      {team.isError ? (
        <Alert
          kind="danger"
          actions={
            <Button size="sm" onClick={() => team.refetch()}>
              Try again
            </Button>
          }
        >
          {problemText(team.error)}
        </Alert>
      ) : null}
      {team.isSuccess ? (
        <DataTable
          label="Team"
          rows={team.data}
          rowKey={(member) => member.id}
          columns={[
            {
              key: "person",
              header: "Person",
              wrap: true,
              cell: (member) => (
                <div>
                  <p className="font-medium">{member.name}</p>
                  <p className="text-body-sm text-muted">{member.email}</p>
                </div>
              ),
            },
            { key: "role", header: "Role", cell: (member) => <RoleCell member={member} /> },
            {
              key: "actions",
              header: "Actions",
              headerHidden: true,
              align: "right",
              wrap: true,
              cell: (member) => <RemoveCell member={member} />,
            },
          ]}
        />
      ) : null}
      <p className="text-body-sm text-muted">
        {ROLES.map((item) => `${item.label}: ${item.detail}`).join(" ")} A role change counts within
        a minute.
      </p>
    </div>
  );
}
