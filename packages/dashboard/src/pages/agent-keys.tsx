import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Copy, Lock, Plus, ShieldCheck, Trash2 } from "lucide-react";
import { type FormEvent, useState } from "react";
import { endOfDay, lastUsedText, mcpAddress, SCOPES, scopeLabel } from "../lib/agent-keys";
import { type AgentKeyScope, ApiProblem, keysApi } from "../lib/settings-api";

const FIELD =
  "h-9 w-full rounded-md border border-control bg-raised px-2 text-base text-ink placeholder:text-placeholder md:text-[13px]";
const SECONDARY_BUTTON =
  "flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-control bg-raised px-3 text-[13px] font-medium text-ink hover:bg-hover disabled:opacity-70";
const CHIP =
  "inline-flex items-center gap-1 rounded-full border border-subtle bg-element px-2 py-0.5 text-xs text-ink";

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

function CopyButton({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // The browser refused. The text is still on screen to select by hand.
    }
  }
  return (
    <button type="button" onClick={copy} className={SECONDARY_BUTTON}>
      {copied ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />}
      {copied ? "Copied" : label}
    </button>
  );
}

function ScopeChip({ id }: { id: AgentKeyScope }) {
  const approval = SCOPES.find((scope) => scope.id === id)?.approval;
  return (
    <span className={CHIP}>
      {approval ? <Lock size={10} aria-hidden /> : null}
      {scopeLabel(id)}
    </span>
  );
}

/** The one place the secret is shown. It is only in this component's memory, and goes when it closes. */
function NewSecret({ secret, onDone }: { secret: string; onDone: () => void }) {
  return (
    <section className="mt-4 rounded-lg border border-success-border bg-success-tint p-4">
      <h2 className="text-base font-semibold text-success-ink">Copy your key now</h2>
      <p className="mt-0.5 text-[13px] text-ink">
        This is the only time you will see it. If you lose it, revoke it and make a new one.
      </p>
      <div className="mt-3 flex items-center gap-2">
        <input
          readOnly
          aria-label="New key"
          value={secret}
          onFocus={(event) => event.currentTarget.select()}
          className={`${FIELD} [font-feature-settings:'zero','tnum']`}
        />
        <CopyButton text={secret} label="Copy key" />
      </div>
      <button type="button" onClick={onDone} className={`${SECONDARY_BUTTON} mt-3`}>
        I have saved it
      </button>
    </section>
  );
}

function NewKeyForm({
  onCreated,
  onCancel,
}: {
  onCreated: (secret: string) => void;
  onCancel: () => void;
}) {
  const client = useQueryClient();
  const [name, setName] = useState("");
  const [scopes, setScopes] = useState<AgentKeyScope[]>([]);
  const [endDate, setEndDate] = useState("");
  const create = useMutation({
    mutationFn: () => keysApi.create({ name, scopes, expiresAt: endOfDay(endDate) }),
    onSuccess: async (made) => {
      await client.invalidateQueries({ queryKey: ["keys"] });
      onCreated(made.secret);
    },
  });

  function toggle(id: AgentKeyScope, on: boolean) {
    setScopes((current) => (on ? [...current, id] : current.filter((scope) => scope !== id)));
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!create.isPending) create.mutate();
  }

  return (
    <form onSubmit={submit} className="mt-4 rounded-lg border border-subtle bg-raised p-4 shadow-1">
      <h2 className="text-base font-semibold">New key</h2>
      <div className="mt-3">
        <label htmlFor="key-name" className="mb-1 block text-xs font-medium">
          Name
        </label>
        <input
          id="key-name"
          value={name}
          maxLength={60}
          required
          placeholder="For example, Claude desktop"
          onChange={(event) => setName(event.target.value)}
          className={FIELD}
        />
      </div>
      <fieldset className="mt-3">
        <legend className="mb-1 text-xs font-medium">What it may do</legend>
        {SCOPES.map((scope) => (
          <label key={scope.id} className="flex items-start gap-2 py-1 text-[13px]">
            <input
              type="checkbox"
              checked={scopes.includes(scope.id)}
              onChange={(event) => toggle(scope.id, event.target.checked)}
              className="mt-0.5 size-4 accent-[var(--accent)]"
            />
            <span>
              {scope.label}
              <span className="block text-xs text-muted">{scope.detail}</span>
            </span>
          </label>
        ))}
      </fieldset>
      <div className="mt-3">
        <label htmlFor="key-end" className="mb-1 block text-xs font-medium">
          Stops working on (optional)
        </label>
        <input
          id="key-end"
          type="date"
          value={endDate}
          onChange={(event) => setEndDate(event.target.value)}
          className={`${FIELD} w-48`}
        />
      </div>
      {create.isError ? <Problem>{problemText(create.error)}</Problem> : null}
      <div className="mt-4 flex gap-2">
        <button
          type="submit"
          disabled={create.isPending || name.trim() === "" || scopes.length === 0}
          className="flex h-9 items-center rounded-md bg-accent px-4 text-[13px] font-medium text-on-accent hover:bg-accent-hover disabled:opacity-50"
        >
          {create.isPending ? "Making the key…" : "Make key"}
        </button>
        <button type="button" onClick={onCancel} className={SECONDARY_BUTTON}>
          Cancel
        </button>
      </div>
    </form>
  );
}

/** Settings > Agent keys and API. Keys are made and revoked here, by the owner only. */
export function AgentKeys({ domain, siteName }: { domain: string; siteName: string }) {
  const client = useQueryClient();
  const keys = useQuery({ queryKey: ["keys"], queryFn: keysApi.list });
  const [making, setMaking] = useState(false);
  const [secret, setSecret] = useState<string | null>(null);
  const [revoking, setRevoking] = useState<string | null>(null);
  const revoke = useMutation({
    mutationFn: (id: string) => keysApi.revoke(id),
    onSuccess: async () => {
      setRevoking(null);
      await client.invalidateQueries({ queryKey: ["keys"] });
    },
  });
  const address = mcpAddress(domain);

  return (
    <div>
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl leading-8 font-semibold tracking-[-0.01em]">
            Agent keys and API
          </h1>
          <p className="mt-1 text-[13px] text-muted">
            Let outside tools like Claude, ChatGPT or Zapier work with {siteName}. Each key only
            does what you allow.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setMaking(true);
            setSecret(null);
          }}
          disabled={making || secret !== null}
          className="flex h-8 shrink-0 items-center gap-1.5 rounded-md bg-accent px-3 text-[13px] font-medium text-on-accent hover:bg-accent-hover disabled:opacity-50"
        >
          <Plus size={14} aria-hidden />
          New key
        </button>
      </div>

      <section className="mt-4 rounded-lg border border-subtle bg-raised p-4 shadow-1">
        <h2 className="text-base font-semibold">MCP server address</h2>
        <p className="mt-0.5 text-[13px] text-muted">
          Paste this into Claude or another AI tool, then add a key. The server is not live yet, so
          tools cannot connect for now.
        </p>
        <div className="mt-3 flex items-center gap-2">
          <input
            readOnly
            aria-label="MCP server address"
            value={address}
            className={`${FIELD} bg-element`}
          />
          <CopyButton text={address} label="Copy" />
        </div>
      </section>

      {secret ? <NewSecret secret={secret} onDone={() => setSecret(null)} /> : null}
      {making ? (
        <NewKeyForm
          onCancel={() => setMaking(false)}
          onCreated={(value) => {
            setMaking(false);
            setSecret(value);
          }}
        />
      ) : null}

      <section className="mt-4 rounded-lg border border-subtle bg-raised p-4 shadow-1">
        {keys.isPending ? <p className="text-[13px] text-muted">Loading keys…</p> : null}
        {keys.isError ? (
          <Problem>
            {problemText(keys.error)}{" "}
            <button type="button" onClick={() => keys.refetch()} className="underline">
              Try again
            </button>
          </Problem>
        ) : null}
        {keys.isSuccess && keys.data.length === 0 ? (
          <p className="text-[13px] text-muted">
            No keys yet. Make one when you want a tool to work with your site.
          </p>
        ) : null}
        {keys.isSuccess && keys.data.length > 0 ? (
          <table className="w-full text-left text-[13px]">
            <thead>
              <tr className="border-b border-subtle text-xs text-muted">
                <th scope="col" className="py-1.5 pr-3 font-medium">
                  Key
                </th>
                <th scope="col" className="py-1.5 pr-3 font-medium">
                  What it may do
                </th>
                <th scope="col" className="py-1.5 pr-3 font-medium">
                  Last used
                </th>
                <th scope="col" className="py-1.5 font-medium">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {keys.data.map((key) => (
                <tr key={key.id} className="border-b border-subtle align-top last:border-0">
                  <td className="py-2 pr-3">
                    <p className="font-medium">{key.name}</p>
                    <p className="text-xs text-muted [font-feature-settings:'zero','tnum']">
                      ap_…{key.lastFour}
                    </p>
                  </td>
                  <td className="py-2 pr-3">
                    <div className="flex flex-wrap gap-1">
                      {key.scopes.map((scope) => (
                        <ScopeChip key={scope} id={scope} />
                      ))}
                    </div>
                    {key.expiresAt ? (
                      <p className="mt-1 text-xs text-muted">
                        Stops working{" "}
                        {new Date(key.expiresAt).toLocaleDateString("en-IN", {
                          dateStyle: "medium",
                        })}
                      </p>
                    ) : null}
                  </td>
                  <td className="py-2 pr-3 whitespace-nowrap">{lastUsedText(key.lastUsedAt)}</td>
                  <td className="py-2 text-right">
                    {revoking === key.id ? (
                      <div className="flex flex-col items-end gap-1">
                        <p className="max-w-48 text-xs text-muted">
                          Anything using this key stops working at once.
                        </p>
                        <div className="flex gap-1">
                          <button
                            type="button"
                            disabled={revoke.isPending}
                            onClick={() => revoke.mutate(key.id)}
                            className="flex h-7 items-center rounded-md border border-danger-border bg-danger-tint px-2 text-xs font-medium text-danger-ink disabled:opacity-70"
                          >
                            {revoke.isPending ? "Revoking…" : "Revoke key"}
                          </button>
                          <button
                            type="button"
                            onClick={() => setRevoking(null)}
                            className="flex h-7 items-center rounded-md border border-control bg-raised px-2 text-xs"
                          >
                            Cancel
                          </button>
                        </div>
                        {revoke.isError ? <Problem>{problemText(revoke.error)}</Problem> : null}
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          revoke.reset();
                          setRevoking(key.id);
                        }}
                        className="inline-flex h-7 items-center gap-1 rounded-md px-2 text-xs text-muted hover:bg-hover hover:text-ink"
                      >
                        <Trash2 size={12} aria-hidden />
                        Revoke
                        <span className="sr-only"> {key.name}</span>
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : null}
        <p className="mt-3 flex items-center gap-2 border-t border-subtle pt-3 text-xs text-muted">
          <ShieldCheck size={14} aria-hidden />
          No key can publish, send email or delete. Those always come to Approvals.
        </p>
      </section>

      <section className="mt-4 rounded-lg border border-subtle bg-raised p-4 shadow-1">
        <h2 className="text-base font-semibold">Scopes you can give a key</h2>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {SCOPES.map((scope) => (
            <span key={scope.id} className={CHIP}>
              {scope.approval ? <Lock size={10} aria-hidden /> : null}
              {scope.label}
              {scope.approval ? ": needs approval" : ""}
            </span>
          ))}
          <span className={CHIP}>
            <Lock size={10} aria-hidden />
            Delete anything: always needs approval
          </span>
        </div>
      </section>
    </div>
  );
}
