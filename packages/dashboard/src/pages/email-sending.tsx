import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CircleCheck, Lock, TriangleAlert } from "lucide-react";
import { type FormEvent, type ReactNode, useEffect, useState } from "react";
import {
  maskedKey,
  recordPurpose,
  recordState,
  WEBHOOK_EVENTS,
  webhookUrl,
} from "../lib/email-sending";
import { ApiProblem, type BotCheck, settingsApi } from "../lib/settings-api";
import { defaultNote, topicsApi } from "../lib/topics";

const FIELD =
  "h-9 w-full rounded-md border border-control bg-raised px-2 text-base text-ink placeholder:text-placeholder md:text-[13px]";
const TEXTAREA =
  "w-full rounded-md border border-control bg-raised px-2 py-2 text-base text-ink placeholder:text-placeholder md:text-[13px]";
const SECONDARY_BUTTON =
  "flex h-8 items-center gap-1.5 rounded-md border border-control bg-raised px-3 text-[13px] font-medium text-ink hover:bg-hover disabled:opacity-70";

function problemText(error: unknown): string {
  return error instanceof ApiProblem
    ? error.message
    : "Something went wrong. Reload the page and try again.";
}

function Card({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <section className="mt-4 rounded-lg border border-subtle bg-raised p-4 shadow-1">
      <h2 className="text-base font-semibold">{title}</h2>
      {note ? <p className="mt-0.5 text-[13px] text-muted">{note}</p> : null}
      <div className="mt-3">{children}</div>
    </section>
  );
}

function Problem({ id, children }: { id?: string; children: ReactNode }) {
  return (
    <p
      id={id}
      role="alert"
      className="mt-2 rounded-md border border-danger-border bg-danger-tint px-2 py-1.5 text-xs text-danger-ink"
    >
      {children}
    </p>
  );
}

/** A status always has an icon and a word, never a colour alone. */
function Status({ state }: { state: "connected" | "needs_setup" | "not_connected" }) {
  if (state === "connected") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-success-border bg-success-tint px-2 py-0.5 text-xs font-medium text-success-ink">
        <CircleCheck size={12} aria-hidden />
        Connected
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-control bg-element px-2 py-0.5 text-xs font-medium text-ink">
      <TriangleAlert size={12} aria-hidden />
      {state === "needs_setup" ? "Needs setup" : "Not connected"}
    </span>
  );
}

function KeyForm({ connected, onDone }: { connected: boolean; onDone: () => void }) {
  const client = useQueryClient();
  const [apiKey, setApiKey] = useState("");
  const save = useMutation({
    mutationFn: () => settingsApi.saveKey(apiKey.trim()),
    onSuccess: async () => {
      setApiKey("");
      await client.invalidateQueries({ queryKey: ["settings"] });
      onDone();
    },
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!save.isPending) save.mutate();
  }

  return (
    <form onSubmit={submit} className="mt-3">
      <label htmlFor="resend-key" className="mb-1 block text-xs font-medium">
        {connected ? "New API key" : "API key"}
      </label>
      <input
        id="resend-key"
        type="password"
        autoComplete="off"
        spellCheck={false}
        required
        value={apiKey}
        onChange={(event) => setApiKey(event.target.value)}
        aria-describedby={save.isError ? "resend-key-problem" : "resend-key-help"}
        className={FIELD}
      />
      <p id="resend-key-help" className="mt-1 text-xs text-muted">
        Create an API key with full access in Resend and paste it here. We test the key, then store
        it encrypted.
      </p>
      {save.isError ? <Problem id="resend-key-problem">{problemText(save.error)}</Problem> : null}
      <div className="mt-3 flex gap-2">
        <button
          type="submit"
          disabled={save.isPending || apiKey.trim() === ""}
          className={SECONDARY_BUTTON}
        >
          {save.isPending ? "Testing the key…" : "Test and save key"}
        </button>
        {connected ? (
          <button type="button" onClick={onDone} className={SECONDARY_BUTTON}>
            Cancel
          </button>
        ) : null}
      </div>
    </form>
  );
}

function ResendCard({
  connected,
  keyLastFour,
  fromName,
  fromAddress,
  postalAddress,
  segmentId,
}: {
  connected: boolean;
  keyLastFour: string;
  fromName: string;
  fromAddress: string;
  postalAddress: string;
  segmentId: string;
}) {
  const client = useQueryClient();
  const [replacing, setReplacing] = useState(false);
  const [name, setName] = useState(fromName);
  const [address, setAddress] = useState(fromAddress);
  const [postal, setPostal] = useState(postalAddress);
  const [segment, setSegment] = useState(segmentId);

  // Start again from the saved values when they change (after a save).
  useEffect(() => {
    setName(fromName);
    setAddress(fromAddress);
    setPostal(postalAddress);
    setSegment(segmentId);
  }, [fromName, fromAddress, postalAddress, segmentId]);

  const segments = useQuery({
    queryKey: ["settings", "segments"],
    queryFn: settingsApi.segments,
    enabled: connected,
  });

  const save = useMutation({
    mutationFn: () =>
      settingsApi.saveEmail({
        ...(name !== fromName ? { fromName: name } : {}),
        ...(address !== fromAddress ? { fromAddress: address } : {}),
        ...(postal !== postalAddress ? { postalAddress: postal } : {}),
        ...(segment !== segmentId && segment !== "" ? { segmentId: segment } : {}),
      }),
    onSuccess: () => client.invalidateQueries({ queryKey: ["settings"] }),
  });

  const dirty =
    name !== fromName ||
    address !== fromAddress ||
    postal !== postalAddress ||
    (segment !== segmentId && segment !== "");
  const options = segments.data ?? [];
  const savedMissing = segment !== "" && !options.some((item) => item.id === segment);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (dirty && !save.isPending) save.mutate();
  }

  return (
    <Card title="Resend account">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium">API key</span>
        <Status state={connected ? "connected" : "not_connected"} />
      </div>

      {connected && !replacing ? (
        <div className="mt-1 flex items-center gap-2">
          <div className="flex h-9 flex-1 items-center gap-2 rounded-md border border-subtle bg-element px-2 text-[13px] text-muted [font-feature-settings:'zero','tnum']">
            <Lock size={14} aria-hidden />
            <span>{maskedKey(keyLastFour)}</span>
          </div>
          <button type="button" onClick={() => setReplacing(true)} className={SECONDARY_BUTTON}>
            Replace key
          </button>
        </div>
      ) : (
        <KeyForm connected={connected} onDone={() => setReplacing(false)} />
      )}
      <p className="mt-2 text-xs text-muted">
        Stored encrypted in your database. Nobody can read it back, not even you or an agent.
      </p>

      {connected ? (
        <form onSubmit={submit} className="mt-4 space-y-3 border-t border-subtle pt-4">
          <div>
            <label htmlFor="segment" className="mb-1 block text-xs font-medium">
              Audience in Resend
            </label>
            <select
              id="segment"
              value={segment}
              onChange={(event) => setSegment(event.target.value)}
              disabled={segments.isPending}
              className={FIELD}
            >
              <option value="">
                {segments.isPending ? "Loading audiences…" : "Choose an audience"}
              </option>
              {savedMissing ? <option value={segment}>Saved audience</option> : null}
              {options.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
            {segments.isError ? (
              <Problem>
                {problemText(segments.error)}{" "}
                <button type="button" onClick={() => segments.refetch()} className="underline">
                  Try again
                </button>
              </Problem>
            ) : null}
            {segments.isSuccess && options.length === 0 ? (
              <p className="mt-1 text-xs text-muted">
                Resend has no audiences yet. Create one in Resend, then reload this page.
              </p>
            ) : null}
          </div>
          <div>
            <label htmlFor="from-name" className="mb-1 block text-xs font-medium">
              From name
            </label>
            <input
              id="from-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={80}
              className={FIELD}
            />
          </div>
          <div>
            <label htmlFor="from-address" className="mb-1 block text-xs font-medium">
              From address
            </label>
            <input
              id="from-address"
              type="email"
              value={address}
              onChange={(event) => setAddress(event.target.value)}
              className={FIELD}
            />
            <p className="mt-1 text-xs text-muted">
              The address must be on a domain verified below.
            </p>
          </div>
          <div>
            <label htmlFor="postal-address" className="mb-1 block text-xs font-medium">
              Postal address
            </label>
            <textarea
              id="postal-address"
              value={postal}
              onChange={(event) => setPostal(event.target.value)}
              rows={3}
              maxLength={700}
              aria-describedby="postal-address-help"
              className={TEXTAREA}
            />
            <p id="postal-address-help" className="mt-1 text-xs text-muted">
              Printed at the bottom of every email to your readers, because email law in many places
              asks for it. Use a street address or a P.O. box. You cannot email readers until it is
              set. Up to 5 lines.
            </p>
            {postalAddress === "" ? (
              <p className="mt-1 text-xs text-danger-ink">Not set yet.</p>
            ) : null}
          </div>
          {save.isError ? <Problem>{problemText(save.error)}</Problem> : null}
          {save.isSuccess && !dirty ? (
            <p role="status" className="text-xs text-success-ink">
              Saved.
            </p>
          ) : null}
          <button
            type="submit"
            disabled={!dirty || save.isPending}
            className="flex h-9 items-center rounded-md bg-accent px-4 text-[13px] font-medium text-on-accent hover:bg-accent-hover disabled:opacity-50"
          >
            {save.isPending ? "Saving…" : "Save changes"}
          </button>
        </form>
      ) : null}
    </Card>
  );
}

function DomainCard({ domain }: { domain: string }) {
  const domains = useQuery({ queryKey: ["settings", "domains"], queryFn: settingsApi.domains });
  const records = (domains.data ?? []).flatMap((item) => item.records);

  return (
    <Card
      title="Sending domain"
      note={`These records prove you own ${domain || "your domain"}, so mail lands in inboxes.`}
    >
      {domains.isPending ? <p className="text-[13px] text-muted">Loading records…</p> : null}
      {domains.isError ? (
        <Problem>
          {problemText(domains.error)}{" "}
          <button type="button" onClick={() => domains.refetch()} className="underline">
            Try again
          </button>
        </Problem>
      ) : null}
      {domains.isSuccess && records.length === 0 ? (
        <p className="text-[13px] text-muted">
          Resend has no sending domain for this key yet. Add one in Resend, then reload this page.
        </p>
      ) : null}
      <p className="text-[13px] text-muted">
        AltPress counts link clicks itself. In Resend, turn off click tracking for this domain, or
        every link is wrapped twice.
      </p>
      {records.length > 0 ? (
        <table className="w-full text-left text-[13px]">
          <thead>
            <tr className="border-b border-subtle text-xs text-muted">
              <th scope="col" className="py-1.5 pr-3 font-medium">
                Record
              </th>
              <th scope="col" className="py-1.5 pr-3 font-medium">
                Name
              </th>
              <th scope="col" className="py-1.5 pr-3 font-medium">
                Purpose
              </th>
              <th scope="col" className="py-1.5 font-medium">
                Status
              </th>
            </tr>
          </thead>
          <tbody>
            {records.map((record) => (
              <tr
                key={`${record.purpose}-${record.name}-${record.type}`}
                className="border-b border-subtle last:border-0"
              >
                <td className="py-2 pr-3">{record.type}</td>
                <td className="py-2 pr-3 break-all">{record.name}</td>
                <td className="py-2 pr-3">{recordPurpose(record.purpose)}</td>
                <td className="py-2">
                  <Status state={recordState(record.status)} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
    </Card>
  );
}

// These three rules are always on. A site that turned them off would break the law or the inbox rules.
const RULES = [
  {
    title: "Double opt-in",
    text: "New readers confirm by email before they get anything.",
    why: "Always on. Nobody gets your newsletter without saying yes.",
  },
  {
    title: "One-click unsubscribe",
    text: "Required by Gmail and Yahoo for bulk senders.",
    why: "Always on. Without it, big inboxes may stop your mail.",
  },
  {
    title: "Stop sending after a hard bounce",
    text: "Protects your sending reputation.",
    why: "Always on. Sending to dead addresses hurts every email you send.",
  },
] as const;

function RulesCard() {
  return (
    <Card title="Rules for every email">
      <ul className="divide-y divide-subtle">
        {RULES.map((rule) => (
          <li key={rule.title} className="flex items-center gap-3 py-2 first:pt-0 last:pb-0">
            <div className="flex-1">
              <p className="text-[13px] font-medium">{rule.title}</p>
              <p className="text-xs text-muted">{rule.text}</p>
              <p className="text-xs text-muted">{rule.why}</p>
            </div>
            <span className="inline-flex items-center gap-1 text-xs font-medium text-muted">
              <Lock size={12} aria-hidden />
              Always on
            </span>
            <input
              type="checkbox"
              checked
              disabled
              readOnly
              aria-label={`${rule.title}: always on`}
              className="relative h-5 w-9 shrink-0 appearance-none rounded-full bg-accent opacity-60 after:absolute after:top-0.5 after:right-0.5 after:size-4 after:rounded-full after:bg-on-accent"
            />
          </li>
        ))}
      </ul>
    </Card>
  );
}

function BotCheckForm({ enabled, onDone }: { enabled: boolean; onDone: () => void }) {
  const client = useQueryClient();
  const [siteKey, setSiteKey] = useState("");
  const [secretKey, setSecretKey] = useState("");
  const save = useMutation({
    mutationFn: () => settingsApi.saveBotCheck(siteKey.trim(), secretKey.trim()),
    onSuccess: async () => {
      setSiteKey("");
      setSecretKey("");
      await client.invalidateQueries({ queryKey: ["settings", "bot-check"] });
      onDone();
    },
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!save.isPending) save.mutate();
  }

  return (
    <form onSubmit={submit} className="mt-3 space-y-3">
      <div>
        <label htmlFor="bot-site-key" className="mb-1 block text-xs font-medium">
          Site key
        </label>
        <input
          id="bot-site-key"
          type="text"
          autoComplete="off"
          spellCheck={false}
          required
          value={siteKey}
          onChange={(event) => setSiteKey(event.target.value)}
          className={FIELD}
        />
      </div>
      <div>
        <label htmlFor="bot-secret-key" className="mb-1 block text-xs font-medium">
          Secret key
        </label>
        <input
          id="bot-secret-key"
          type="password"
          autoComplete="off"
          spellCheck={false}
          required
          value={secretKey}
          onChange={(event) => setSecretKey(event.target.value)}
          aria-describedby={save.isError ? "bot-check-problem" : "bot-check-help"}
          className={FIELD}
        />
        <p id="bot-check-help" className="mt-1 text-xs text-muted">
          In your Cloudflare dashboard, open Turnstile and add a widget. Use your site address as
          the hostname. Paste both keys here. We test the secret key, then store it encrypted.
        </p>
      </div>
      {save.isError ? <Problem id="bot-check-problem">{problemText(save.error)}</Problem> : null}
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={save.isPending || siteKey.trim() === "" || secretKey.trim() === ""}
          className={SECONDARY_BUTTON}
        >
          {save.isPending ? "Testing the keys…" : "Test and save keys"}
        </button>
        {enabled ? (
          <button type="button" onClick={onDone} className={SECONDARY_BUTTON}>
            Cancel
          </button>
        ) : null}
      </div>
    </form>
  );
}

function WebhookForm({ connected, onDone }: { connected: boolean; onDone: () => void }) {
  const client = useQueryClient();
  const [secret, setSecret] = useState("");
  const save = useMutation({
    mutationFn: () => settingsApi.saveWebhook(secret.trim()),
    onSuccess: async () => {
      setSecret("");
      await client.invalidateQueries({ queryKey: ["settings", "webhook"] });
      onDone();
    },
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!save.isPending) save.mutate();
  }

  return (
    <form onSubmit={submit} className="mt-3">
      <label htmlFor="webhook-secret" className="mb-1 block text-xs font-medium">
        {connected ? "New signing secret" : "Signing secret"}
      </label>
      <input
        id="webhook-secret"
        type="password"
        autoComplete="off"
        spellCheck={false}
        required
        value={secret}
        onChange={(event) => setSecret(event.target.value)}
        aria-describedby={save.isError ? "webhook-problem" : "webhook-help"}
        className={FIELD}
      />
      <p id="webhook-help" className="mt-1 text-xs text-muted">
        It starts with whsec_. Resend shows it on the webhook's page. We store it encrypted.
      </p>
      {save.isError ? <Problem id="webhook-problem">{problemText(save.error)}</Problem> : null}
      <div className="mt-3 flex gap-2">
        <button
          type="submit"
          disabled={save.isPending || secret.trim() === ""}
          className={SECONDARY_BUTTON}
        >
          {save.isPending ? "Saving…" : "Save secret"}
        </button>
        {connected ? (
          <button type="button" onClick={onDone} className={SECONDARY_BUTTON}>
            Cancel
          </button>
        ) : null}
      </div>
    </form>
  );
}

/** Lets Resend tell AltPress about unsubscribes, spam complaints and bounces. Off until the secret is saved. */
function WebhookCard() {
  const [replacing, setReplacing] = useState(false);
  const status = useQuery({ queryKey: ["settings", "webhook"], queryFn: settingsApi.webhook });
  const url = webhookUrl(window.location.origin);

  return (
    <Card
      title="Unsubscribes and bounces from Resend"
      note="When a reader unsubscribes, marks a mail as spam, or their address bounces for good, Resend tells your site and the reader is taken off the list."
    >
      <ol className="list-decimal space-y-1 pl-5 text-[13px]">
        <li>
          In Resend, open Webhooks and add a webhook with this address:
          <code className="mt-1 block break-all rounded-md border border-subtle bg-element px-2 py-1 text-xs [font-feature-settings:'zero','tnum']">
            {url}
          </code>
        </li>
        <li>
          Choose these events:{" "}
          {WEBHOOK_EVENTS.map((name, index) => (
            <span key={name}>
              {index > 0 ? ", " : ""}
              <code className="text-xs [font-feature-settings:'zero','tnum']">{name}</code>
            </span>
          ))}
          .
        </li>
        <li>Copy the signing secret from the webhook's page and paste it below.</li>
      </ol>

      {status.isPending ? <p className="mt-3 text-[13px] text-muted">Loading…</p> : null}
      {status.isError ? (
        <Problem>
          {problemText(status.error)}{" "}
          <button type="button" onClick={() => status.refetch()} className="underline">
            Try again
          </button>
        </Problem>
      ) : null}
      {status.data ? (
        <>
          <div className="mt-3 flex items-center justify-between">
            <span className="text-xs font-medium">Signing secret</span>
            <Status state={status.data.connected ? "connected" : "not_connected"} />
          </div>
          {status.data.connected && !replacing ? (
            <div className="mt-1 flex items-center gap-2">
              <div className="flex h-9 flex-1 items-center gap-2 rounded-md border border-subtle bg-element px-2 text-[13px] text-muted [font-feature-settings:'zero','tnum']">
                <Lock size={14} aria-hidden />
                <span>{maskedKey(status.data.secretLastFour)}</span>
              </div>
              <button type="button" onClick={() => setReplacing(true)} className={SECONDARY_BUTTON}>
                Replace secret
              </button>
            </div>
          ) : (
            <WebhookForm connected={status.data.connected} onDone={() => setReplacing(false)} />
          )}
        </>
      ) : null}
    </Card>
  );
}

/** The bot check on the sign-up form. Off until the owner adds the two Turnstile keys. */
function BotCheckCard() {
  const client = useQueryClient();
  const [replacing, setReplacing] = useState(false);
  const check = useQuery({ queryKey: ["settings", "bot-check"], queryFn: settingsApi.botCheck });
  const turnOff = useMutation({
    mutationFn: settingsApi.turnOffBotCheck,
    onSuccess: () => client.invalidateQueries({ queryKey: ["settings", "bot-check"] }),
  });
  const data: BotCheck | undefined = check.data;

  return (
    <Card
      title="Bot check for the sign-up form"
      note="Cloudflare Turnstile asks new readers to show they are people before we send them a confirm email. It is free and it does not use cookies."
    >
      {check.isPending ? <p className="text-[13px] text-muted">Loading…</p> : null}
      {check.isError ? (
        <Problem>
          {problemText(check.error)}{" "}
          <button type="button" onClick={() => check.refetch()} className="underline">
            Try again
          </button>
        </Problem>
      ) : null}
      {data ? (
        <>
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium">Turnstile keys</span>
            <Status state={data.enabled ? "connected" : "not_connected"} />
          </div>
          {data.enabled && !replacing ? (
            <>
              <dl className="mt-2 space-y-1 text-[13px]">
                <div className="flex gap-2">
                  <dt className="w-24 text-muted">Site key</dt>
                  <dd className="min-w-0 break-all [font-feature-settings:'zero','tnum']">
                    {data.siteKey}
                  </dd>
                </div>
                <div className="flex gap-2">
                  <dt className="w-24 text-muted">Secret key</dt>
                  <dd className="flex items-center gap-1.5 text-muted [font-feature-settings:'zero','tnum']">
                    <Lock size={14} aria-hidden />
                    {maskedKey(data.secretLastFour)}
                  </dd>
                </div>
              </dl>
              {turnOff.isError ? <Problem>{problemText(turnOff.error)}</Problem> : null}
              <div className="mt-3 flex gap-2">
                <button
                  type="button"
                  onClick={() => setReplacing(true)}
                  className={SECONDARY_BUTTON}
                >
                  Replace keys
                </button>
                <button
                  type="button"
                  disabled={turnOff.isPending}
                  onClick={() => turnOff.mutate()}
                  className={SECONDARY_BUTTON}
                >
                  {turnOff.isPending ? "Turning off…" : "Turn off the check"}
                </button>
              </div>
            </>
          ) : (
            <BotCheckForm enabled={data.enabled} onDone={() => setReplacing(false)} />
          )}
        </>
      ) : null}
    </Card>
  );
}

/** Settings > Email sending. Connects Resend and shows what the owner must set up. */
function TopicsCard() {
  const queryClient = useQueryClient();
  const topics = useQuery({ queryKey: ["topics"], queryFn: topicsApi.list });
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [mainNewsletter, setMainNewsletter] = useState(true);
  const add = useMutation({
    mutationFn: () =>
      topicsApi.create({
        name,
        description,
        defaultSubscription: mainNewsletter ? "opt_in" : "opt_out",
      }),
    onSuccess: () => {
      setName("");
      setDescription("");
      void queryClient.invalidateQueries({ queryKey: ["topics"] });
    },
  });

  return (
    <Card
      title="Topics"
      note="A topic is a kind of email readers can choose to get. Every email goes to one topic, and readers can leave a topic on Resend's preference page."
    >
      {topics.isPending ? <p className="text-[13px] text-muted">Loading topics…</p> : null}
      {topics.isError ? (
        <Problem>
          {problemText(topics.error)}{" "}
          <button type="button" onClick={() => topics.refetch()} className="underline">
            Try again
          </button>
        </Problem>
      ) : null}
      {topics.isSuccess && topics.data.length === 0 ? (
        <p className="text-[13px] text-muted">
          No topics yet. Add one, for example "Weekly newsletter", before you email readers.
        </p>
      ) : null}
      {topics.isSuccess && topics.data.length > 0 ? (
        <ul className="mb-4 divide-y divide-subtle text-[13px]">
          {topics.data.map((topic) => (
            <li key={topic.id} className="py-2">
              <span className="font-medium">{topic.name}</span>
              <span className="ml-2 text-xs text-muted">{defaultNote(topic)}</span>
              {topic.description ? <p className="text-xs text-muted">{topic.description}</p> : null}
            </li>
          ))}
        </ul>
      ) : null}
      {topics.isSuccess ? (
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            add.mutate();
          }}
        >
          <div>
            <label htmlFor="topic-name" className="mb-1 block text-xs font-medium">
              Topic name
            </label>
            <input
              id="topic-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={50}
              className={FIELD}
            />
          </div>
          <div>
            <label htmlFor="topic-description" className="mb-1 block text-xs font-medium">
              Short description (optional)
            </label>
            <input
              id="topic-description"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              maxLength={200}
              className={FIELD}
            />
          </div>
          <fieldset>
            <legend className="mb-1 text-xs font-medium">Who gets it</legend>
            <label className="flex items-center gap-2 py-1 text-[13px]">
              <input
                type="radio"
                name="topic-default"
                checked={mainNewsletter}
                onChange={() => setMainNewsletter(true)}
              />
              Every reader (your main newsletter)
            </label>
            <label className="flex items-center gap-2 py-1 text-[13px]">
              <input
                type="radio"
                name="topic-default"
                checked={!mainNewsletter}
                onChange={() => setMainNewsletter(false)}
              />
              Only readers who ask for it
            </label>
            <p className="mt-1 text-xs text-muted">
              You cannot change this after the topic is made, because Resend does not allow it.
            </p>
          </fieldset>
          {add.isError ? <Problem>{problemText(add.error)}</Problem> : null}
          {add.isSuccess ? (
            <p role="status" className="text-xs text-success-ink">
              Topic added.
            </p>
          ) : null}
          <button
            type="submit"
            disabled={add.isPending || name.trim() === ""}
            className={SECONDARY_BUTTON}
          >
            {add.isPending ? "Adding the topic…" : "Add topic"}
          </button>
        </form>
      ) : null}
    </Card>
  );
}

export function EmailSending({ domain }: { domain: string }) {
  const settings = useQuery({ queryKey: ["settings"], queryFn: settingsApi.get });

  return (
    <div>
      <h1 className="text-2xl leading-8 font-semibold tracking-[-0.01em]">Email sending</h1>
      <p className="mt-1 text-[13px] text-muted">
        AltPress sends your newsletter and sign-in emails through your own Resend account.
      </p>

      {settings.isPending ? <p className="mt-6 text-[13px] text-muted">Loading settings…</p> : null}
      {settings.isError ? (
        <Problem>
          {problemText(settings.error)}{" "}
          <button type="button" onClick={() => settings.refetch()} className="underline">
            Try again
          </button>
        </Problem>
      ) : null}
      {settings.isSuccess ? (
        <>
          <ResendCard
            connected={settings.data.connected}
            keyLastFour={settings.data.keyLastFour}
            fromName={settings.data.fromName}
            fromAddress={settings.data.fromAddress}
            postalAddress={settings.data.postalAddress}
            segmentId={settings.data.segmentId}
          />
          {settings.data.connected ? <TopicsCard /> : null}
          {settings.data.connected ? <DomainCard domain={domain} /> : null}
          <RulesCard />
          {settings.data.connected ? <WebhookCard /> : null}
          <BotCheckCard />
        </>
      ) : null}
    </div>
  );
}
