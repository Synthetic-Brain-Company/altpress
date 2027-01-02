import {
  Alert,
  Button,
  Card,
  CardHeader,
  Checkbox,
  DataTable,
  Field,
  InlineError,
  Input,
  SectionHeader,
  Skeleton,
  Tag,
} from "@altpress/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Copy, Lock, Plus, ShieldCheck, Trash2 } from "lucide-react";
import { type FormEvent, useState } from "react";
import { endOfDay, lastUsedText, mcpAddress, SCOPES, scopeLabel } from "../lib/agent-keys";
import { type AgentKey, type AgentKeyScope, ApiProblem, keysApi } from "../lib/settings-api";

function problemText(error: unknown): string {
  return error instanceof ApiProblem
    ? error.message
    : "Something went wrong. Reload the page and try again.";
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
    <Button icon={copied ? Check : Copy} onClick={copy}>
      {copied ? "Copied" : label}
    </Button>
  );
}

/** A scope as a small label. A lock means the action always waits for approval. */
function ScopeTag({ locked, children }: { locked?: boolean; children: string }) {
  return (
    <Tag>
      <span className="inline-flex items-center gap-1">
        {locked ? <Lock size={10} aria-hidden /> : null}
        {children}
      </span>
    </Tag>
  );
}

/** The one place the secret is shown. It is only in this component's memory, and goes when it closes. */
function NewSecret({ secret, onDone }: { secret: string; onDone: () => void }) {
  return (
    <section aria-label="Your new key">
      <Alert kind="success">
        <div className="flex flex-col gap-3">
          <div>
            <h3 className="text-heading-sm">Copy your key now</h3>
            <p className="text-body-sm">
              This is the only time you will see it. If you lose it, revoke it and make a new one.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Input
              readOnly
              aria-label="New key"
              value={secret}
              onFocus={(event) => event.currentTarget.select()}
            />
            <CopyButton text={secret} label="Copy key" />
          </div>
          <div>
            <Button onClick={onDone}>I have saved it</Button>
          </div>
        </div>
      </Alert>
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
    <Card>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <CardHeader title="New key" />
        <Field label="Name" htmlFor="key-name">
          <Input
            id="key-name"
            value={name}
            maxLength={60}
            required
            placeholder="For example, Claude desktop"
            onChange={(event) => setName(event.target.value)}
          />
        </Field>
        <fieldset>
          <legend className="mb-2 text-body-sm font-medium">What it may do</legend>
          {SCOPES.map((scope) => (
            <label
              key={scope.id}
              htmlFor={`scope-${scope.id}`}
              className="flex items-start gap-2 py-1 text-body"
            >
              <span className="mt-1">
                <Checkbox
                  id={`scope-${scope.id}`}
                  checked={scopes.includes(scope.id)}
                  onChange={(event) => toggle(scope.id, event.target.checked)}
                />
              </span>
              <span>
                {scope.label}
                <span className="block text-body-sm text-muted">{scope.detail}</span>
              </span>
            </label>
          ))}
        </fieldset>
        <Field label="Stops working on (optional)" htmlFor="key-end">
          <div className="w-48">
            <Input
              id="key-end"
              type="date"
              value={endDate}
              onChange={(event) => setEndDate(event.target.value)}
            />
          </div>
        </Field>
        {create.isError ? <InlineError>{problemText(create.error)}</InlineError> : null}
        <div className="flex justify-end gap-2">
          <Button onClick={onCancel}>Cancel</Button>
          <Button
            type="submit"
            kind="primary"
            disabled={create.isPending || name.trim() === "" || scopes.length === 0}
          >
            {create.isPending ? "Making the key…" : "Make key"}
          </Button>
        </div>
      </form>
    </Card>
  );
}

/** Revoke one key, after a short question. */
function RevokeCell({ agentKey }: { agentKey: AgentKey }) {
  const client = useQueryClient();
  const [asking, setAsking] = useState(false);
  const revoke = useMutation({
    mutationFn: () => keysApi.revoke(agentKey.id),
    onSuccess: async () => {
      setAsking(false);
      await client.invalidateQueries({ queryKey: ["keys"] });
    },
  });

  if (asking) {
    return (
      <div className="flex flex-col items-end gap-2">
        <p className="max-w-48 text-body-sm text-muted">
          Anything using this key stops working at once.
        </p>
        <div className="flex gap-2">
          <Button
            size="sm"
            kind="danger"
            disabled={revoke.isPending}
            onClick={() => revoke.mutate()}
          >
            {revoke.isPending ? "Revoking…" : "Revoke key"}
          </Button>
          <Button size="sm" onClick={() => setAsking(false)}>
            Cancel
          </Button>
        </div>
        {revoke.isError ? <InlineError>{problemText(revoke.error)}</InlineError> : null}
      </div>
    );
  }
  return (
    <Button
      size="sm"
      kind="ghost"
      icon={Trash2}
      onClick={() => {
        revoke.reset();
        setAsking(true);
      }}
    >
      Revoke
      <span className="sr-only"> {agentKey.name}</span>
    </Button>
  );
}

/** Settings > Agent keys and API. Keys are made and revoked here, by the owner only. */
export function AgentKeys({ domain, siteName }: { domain: string; siteName: string }) {
  const keys = useQuery({ queryKey: ["keys"], queryFn: keysApi.list });
  const [making, setMaking] = useState(false);
  const [secret, setSecret] = useState<string | null>(null);
  const address = mcpAddress(domain);

  return (
    <div className="flex flex-col gap-6">
      <SectionHeader
        title="Agent keys and API"
        description={`Let outside tools like Claude, ChatGPT or Zapier work with ${siteName}. Each key only does what you allow.`}
        actions={
          <Button
            kind="primary"
            icon={Plus}
            onClick={() => {
              setMaking(true);
              setSecret(null);
            }}
            disabled={making || secret !== null}
          >
            New key
          </Button>
        }
      />

      <section aria-label="MCP server address">
        <Card>
          <CardHeader
            title="MCP server address"
            note="Paste this into Claude or another AI tool, then add a key. The server is not live yet, so tools cannot connect for now."
          />
          <div className="flex items-center gap-2">
            <Input readOnly aria-label="MCP server address" value={address} />
            <CopyButton text={address} label="Copy" />
          </div>
        </Card>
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

      {keys.isPending ? (
        <>
          <p className="sr-only">Loading keys…</p>
          <Skeleton rows={3} />
        </>
      ) : null}
      {keys.isError ? (
        <Alert
          kind="danger"
          actions={
            <Button size="sm" onClick={() => keys.refetch()}>
              Try again
            </Button>
          }
        >
          {problemText(keys.error)}
        </Alert>
      ) : null}
      {keys.isSuccess && keys.data.length === 0 ? (
        <p className="text-body-sm text-muted">
          No keys yet. Make one when you want a tool to work with your site.
        </p>
      ) : null}
      {keys.isSuccess && keys.data.length > 0 ? (
        <DataTable
          label="Agent keys"
          rows={keys.data}
          rowKey={(key) => key.id}
          columns={[
            {
              key: "key",
              header: "Key",
              wrap: true,
              cell: (key) => (
                <div>
                  <p className="font-medium">{key.name}</p>
                  <p className="text-body-sm text-muted [font-feature-settings:'zero','tnum']">
                    ap_…{key.lastFour}
                  </p>
                </div>
              ),
            },
            {
              key: "scopes",
              header: "What it may do",
              wrap: true,
              cell: (key) => (
                <div className="flex flex-col gap-1">
                  <div className="flex flex-wrap gap-1">
                    {key.scopes.map((scope) => (
                      <ScopeTag
                        key={scope}
                        locked={SCOPES.find((item) => item.id === scope)?.approval}
                      >
                        {scopeLabel(scope)}
                      </ScopeTag>
                    ))}
                  </div>
                  {key.expiresAt ? (
                    <p className="text-body-sm text-muted">
                      Stops working{" "}
                      {new Date(key.expiresAt).toLocaleDateString("en-IN", { dateStyle: "medium" })}
                    </p>
                  ) : null}
                </div>
              ),
            },
            { key: "used", header: "Last used", cell: (key) => lastUsedText(key.lastUsedAt) },
            {
              key: "actions",
              header: "Actions",
              headerHidden: true,
              align: "right",
              wrap: true,
              cell: (key) => <RevokeCell agentKey={key} />,
            },
          ]}
        />
      ) : null}
      <p className="flex items-center gap-2 text-body-sm text-muted">
        <ShieldCheck size={14} aria-hidden />
        No key can publish, send email or delete. Those always come to Approvals.
      </p>

      <section aria-label="Scopes you can give a key">
        <Card>
          <CardHeader title="Scopes you can give a key" />
          <div className="flex flex-wrap gap-2">
            {SCOPES.map((scope) => (
              <ScopeTag key={scope.id} locked={scope.approval}>
                {`${scope.label}${scope.approval ? ": needs approval" : ""}`}
              </ScopeTag>
            ))}
            <ScopeTag locked>Delete anything: always needs approval</ScopeTag>
          </div>
        </Card>
      </section>
    </div>
  );
}
