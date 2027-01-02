import {
  Alert,
  Button,
  Card,
  CardHeader,
  DataTable,
  Field,
  Input,
  Pill,
  SectionHeader,
  Select,
  Skeleton,
  Switch,
  Textarea,
} from "@altpress/ui";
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

function problemText(error: unknown): string {
  return error instanceof ApiProblem
    ? error.message
    : "Something went wrong. Reload the page and try again.";
}

/** One group on this screen: a card with a title, a one-line note and the parts inside. */
function Block({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <section aria-label={title}>
      <Card>
        <CardHeader title={title} note={note} />
        <div className="flex flex-col gap-4">{children}</div>
      </Card>
    </section>
  );
}

/** A problem with a way to try again, or only the words when there is nothing to retry. */
function Problem({
  id,
  retry,
  children,
}: {
  id?: string;
  retry?: () => void;
  children: ReactNode;
}) {
  return (
    <div id={id}>
      <Alert
        kind="danger"
        actions={
          retry ? (
            <Button size="sm" onClick={retry}>
              Try again
            </Button>
          ) : undefined
        }
      >
        {children}
      </Alert>
    </div>
  );
}

/** A status always has an icon and a word, never a colour alone. */
function Status({ state }: { state: "connected" | "needs_setup" | "not_connected" }) {
  if (state === "connected") {
    return (
      <Pill tone="success" icon={CircleCheck}>
        Connected
      </Pill>
    );
  }
  return (
    <Pill tone="neutral" icon={TriangleAlert}>
      {state === "needs_setup" ? "Needs setup" : "Not connected"}
    </Pill>
  );
}

/** A key that was saved. It shows the last four characters and nothing else. */
function Masked({ children }: { children: ReactNode }) {
  return (
    <div className="flex h-(--control-md) min-w-0 flex-1 items-center gap-2 rounded-md border border-subtle bg-element px-3 text-body text-muted [font-feature-settings:'zero','tnum']">
      <Lock size={14} aria-hidden />
      <span>{children}</span>
    </div>
  );
}

/** A line of text with the name of a thing, in the same type as a key. */
function Code({ children }: { children: ReactNode }) {
  return <code className="text-body-sm [font-feature-settings:'zero','tnum']">{children}</code>;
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
    <form onSubmit={submit} className="flex flex-col gap-4">
      <Field
        label={connected ? "New API key" : "API key"}
        htmlFor="resend-key"
        help="Create an API key with full access in Resend and paste it here. We test the key, then store it encrypted."
      >
        <Input
          id="resend-key"
          type="password"
          autoComplete="off"
          spellCheck={false}
          required
          value={apiKey}
          onChange={(event) => setApiKey(event.target.value)}
        />
      </Field>
      {save.isError ? <Problem id="resend-key-problem">{problemText(save.error)}</Problem> : null}
      <div className="flex justify-end gap-2">
        {connected ? <Button onClick={onDone}>Cancel</Button> : null}
        <Button type="submit" disabled={save.isPending || apiKey.trim() === ""}>
          {save.isPending ? "Testing the key…" : "Test and save key"}
        </Button>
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
    <Block title="Resend account">
      <div className="flex items-center justify-between">
        <span className="text-body-sm font-medium">Connection</span>
        <Status state={connected ? "connected" : "not_connected"} />
      </div>

      {connected && !replacing ? (
        <div className="flex items-center gap-2">
          <Masked>{maskedKey(keyLastFour)}</Masked>
          <Button onClick={() => setReplacing(true)}>Replace key</Button>
        </div>
      ) : (
        <KeyForm connected={connected} onDone={() => setReplacing(false)} />
      )}
      <p className="text-caption text-muted">
        Stored encrypted in your database. Nobody can read it back, not even you or an agent.
      </p>

      {connected ? (
        <form onSubmit={submit} className="flex flex-col gap-4 border-t border-subtle pt-4">
          <Field label="Audience in Resend" htmlFor="segment">
            <Select
              id="segment"
              value={segment}
              onChange={(event) => setSegment(event.target.value)}
              disabled={segments.isPending}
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
            </Select>
          </Field>
          {segments.isError ? (
            <Problem retry={() => segments.refetch()}>{problemText(segments.error)}</Problem>
          ) : null}
          {segments.isSuccess && options.length === 0 ? (
            <p className="text-caption text-muted">
              Resend has no audiences yet. Create one in Resend, then reload this page.
            </p>
          ) : null}
          <Field label="From name" htmlFor="from-name">
            <Input
              id="from-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={80}
            />
          </Field>
          <Field
            label="From address"
            htmlFor="from-address"
            help="The address must be on a domain verified below."
          >
            <Input
              id="from-address"
              type="email"
              value={address}
              onChange={(event) => setAddress(event.target.value)}
            />
          </Field>
          <Field
            label="Postal address"
            htmlFor="postal-address"
            help="Printed at the bottom of every email to your readers, because email law in many places asks for it. Use a street address or a P.O. box. You cannot email readers until it is set. Up to 5 lines."
          >
            <Textarea
              id="postal-address"
              value={postal}
              onChange={(event) => setPostal(event.target.value)}
              rows={3}
              maxLength={700}
            />
          </Field>
          {postalAddress === "" ? (
            <p className="text-body-sm text-danger-ink">Not set yet.</p>
          ) : null}
          {save.isError ? <Problem>{problemText(save.error)}</Problem> : null}
          {save.isSuccess && !dirty ? <Alert kind="success">Saved.</Alert> : null}
          <div className="flex justify-end">
            <Button type="submit" kind="primary" disabled={!dirty || save.isPending}>
              {save.isPending ? "Saving…" : "Save changes"}
            </Button>
          </div>
        </form>
      ) : null}
    </Block>
  );
}

function DomainCard({ domain }: { domain: string }) {
  const domains = useQuery({ queryKey: ["settings", "domains"], queryFn: settingsApi.domains });
  const records = (domains.data ?? []).flatMap((item) => item.records);

  return (
    <Block
      title="Sending domain"
      note={`These records prove you own ${domain || "your domain"}, so mail lands in inboxes.`}
    >
      {domains.isPending ? (
        <>
          <p className="sr-only">Loading records…</p>
          <Skeleton rows={2} />
        </>
      ) : null}
      {domains.isError ? (
        <Problem retry={() => domains.refetch()}>{problemText(domains.error)}</Problem>
      ) : null}
      {domains.isSuccess && records.length === 0 ? (
        <p className="text-body-sm text-muted">
          Resend has no sending domain for this key yet. Add one in Resend, then reload this page.
        </p>
      ) : null}
      <p className="text-body-sm text-muted">
        AltPress counts link clicks itself. In Resend, turn off click tracking for this domain, or
        every link is wrapped twice.
      </p>
      {records.length > 0 ? (
        <DataTable
          label="DNS records"
          rows={records}
          rowKey={(record) => `${record.purpose}-${record.name}-${record.type}`}
          columns={[
            { key: "type", header: "Record", cell: (record) => record.type },
            {
              key: "name",
              header: "Name",
              cell: (record) => <span className="break-all">{record.name}</span>,
            },
            {
              key: "purpose",
              header: "Purpose",
              cell: (record) => recordPurpose(record.purpose),
            },
            {
              key: "status",
              header: "Status",
              cell: (record) => <Status state={recordState(record.status)} />,
            },
          ]}
        />
      ) : null}
    </Block>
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
    <Block title="Rules for every email">
      <ul className="flex flex-col divide-y divide-subtle">
        {RULES.map((rule) => (
          <li key={rule.title} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
            <div className="flex-1">
              <p className="text-body font-medium">{rule.title}</p>
              <p className="text-body-sm text-muted">{rule.text}</p>
              <p className="text-body-sm text-muted">{rule.why}</p>
            </div>
            <span className="inline-flex items-center gap-1 text-caption font-medium text-muted">
              <Lock size={12} aria-hidden />
              Always on
            </span>
            <Switch label={`${rule.title}: always on`} checked onChange={() => {}} disabled />
          </li>
        ))}
      </ul>
    </Block>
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
    <form onSubmit={submit} className="flex flex-col gap-4">
      <Field label="Site key" htmlFor="bot-site-key">
        <Input
          id="bot-site-key"
          type="text"
          autoComplete="off"
          spellCheck={false}
          required
          value={siteKey}
          onChange={(event) => setSiteKey(event.target.value)}
        />
      </Field>
      <Field
        label="Secret key"
        htmlFor="bot-secret-key"
        help="In your Cloudflare dashboard, open Turnstile and add a widget. Use your site address as the hostname. Paste both keys here. We test the secret key, then store it encrypted."
      >
        <Input
          id="bot-secret-key"
          type="password"
          autoComplete="off"
          spellCheck={false}
          required
          value={secretKey}
          onChange={(event) => setSecretKey(event.target.value)}
        />
      </Field>
      {save.isError ? <Problem id="bot-check-problem">{problemText(save.error)}</Problem> : null}
      <div className="flex justify-end gap-2">
        {enabled ? <Button onClick={onDone}>Cancel</Button> : null}
        <Button
          type="submit"
          disabled={save.isPending || siteKey.trim() === "" || secretKey.trim() === ""}
        >
          {save.isPending ? "Testing the keys…" : "Test and save keys"}
        </Button>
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
    <form onSubmit={submit} className="flex flex-col gap-4">
      <Field
        label={connected ? "New signing secret" : "Signing secret"}
        htmlFor="webhook-secret"
        help="It starts with whsec_. Resend shows it on the webhook's page. We store it encrypted."
      >
        <Input
          id="webhook-secret"
          type="password"
          autoComplete="off"
          spellCheck={false}
          required
          value={secret}
          onChange={(event) => setSecret(event.target.value)}
        />
      </Field>
      {save.isError ? <Problem id="webhook-problem">{problemText(save.error)}</Problem> : null}
      <div className="flex justify-end gap-2">
        {connected ? <Button onClick={onDone}>Cancel</Button> : null}
        <Button type="submit" disabled={save.isPending || secret.trim() === ""}>
          {save.isPending ? "Saving…" : "Save secret"}
        </Button>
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
    <Block
      title="Unsubscribes and bounces from Resend"
      note="When a reader unsubscribes, marks a mail as spam, or their address bounces for good, Resend tells your site and the reader is taken off the list."
    >
      <ol className="list-decimal space-y-1 pl-5 text-body-sm">
        <li>
          In Resend, open Webhooks and add a webhook with this address:
          <code className="mt-1 block break-all rounded-md border border-subtle bg-element px-2 py-1 text-caption [font-feature-settings:'zero','tnum']">
            {url}
          </code>
        </li>
        <li>
          Choose these events:{" "}
          {WEBHOOK_EVENTS.map((name, index) => (
            <span key={name}>
              {index > 0 ? ", " : ""}
              <Code>{name}</Code>
            </span>
          ))}
          .
        </li>
        <li>Copy the signing secret from the webhook's page and paste it below.</li>
      </ol>

      {status.isPending ? (
        <>
          <p className="sr-only">Loading…</p>
          <Skeleton rows={1} />
        </>
      ) : null}
      {status.isError ? (
        <Problem retry={() => status.refetch()}>{problemText(status.error)}</Problem>
      ) : null}
      {status.data ? (
        <>
          <div className="flex items-center justify-between">
            <span className="text-body-sm font-medium">Signing secret</span>
            <Status state={status.data.connected ? "connected" : "not_connected"} />
          </div>
          {status.data.connected && !replacing ? (
            <div className="flex items-center gap-2">
              <Masked>{maskedKey(status.data.secretLastFour)}</Masked>
              <Button onClick={() => setReplacing(true)}>Replace secret</Button>
            </div>
          ) : (
            <WebhookForm connected={status.data.connected} onDone={() => setReplacing(false)} />
          )}
        </>
      ) : null}
    </Block>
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
    <Block
      title="Bot check for the sign-up form"
      note="Cloudflare Turnstile asks new readers to show they are people before we send them a confirm email. It is free and it does not use cookies."
    >
      {check.isPending ? (
        <>
          <p className="sr-only">Loading…</p>
          <Skeleton rows={1} />
        </>
      ) : null}
      {check.isError ? (
        <Problem retry={() => check.refetch()}>{problemText(check.error)}</Problem>
      ) : null}
      {data ? (
        <>
          <div className="flex items-center justify-between">
            <span className="text-body-sm font-medium">Turnstile keys</span>
            <Status state={data.enabled ? "connected" : "not_connected"} />
          </div>
          {data.enabled && !replacing ? (
            <>
              <dl className="flex flex-col gap-1 text-body-sm">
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
              <div className="flex justify-end gap-2">
                <Button onClick={() => setReplacing(true)}>Replace keys</Button>
                <Button disabled={turnOff.isPending} onClick={() => turnOff.mutate()}>
                  {turnOff.isPending ? "Turning off…" : "Turn off the check"}
                </Button>
              </div>
            </>
          ) : (
            <BotCheckForm enabled={data.enabled} onDone={() => setReplacing(false)} />
          )}
        </>
      ) : null}
    </Block>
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
    <Block
      title="Topics"
      note="A topic is a kind of email readers can choose to get. Every email goes to one topic, and readers can leave a topic on Resend's preference page."
    >
      {topics.isPending ? (
        <>
          <p className="sr-only">Loading topics…</p>
          <Skeleton rows={2} />
        </>
      ) : null}
      {topics.isError ? (
        <Problem retry={() => topics.refetch()}>{problemText(topics.error)}</Problem>
      ) : null}
      {topics.isSuccess && topics.data.length === 0 ? (
        <p className="text-body-sm text-muted">
          No topics yet. Add one, for example "Weekly newsletter", before you email readers.
        </p>
      ) : null}
      {topics.isSuccess && topics.data.length > 0 ? (
        <ul className="flex flex-col divide-y divide-subtle text-body">
          {topics.data.map((topic) => (
            <li key={topic.id} className="py-2 first:pt-0 last:pb-0">
              <span className="font-medium">{topic.name}</span>
              <span className="ml-2 text-caption text-muted">{defaultNote(topic)}</span>
              {topic.description ? (
                <p className="text-body-sm text-muted">{topic.description}</p>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      {topics.isSuccess ? (
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            add.mutate();
          }}
        >
          <Field label="Topic name" htmlFor="topic-name">
            <Input
              id="topic-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={50}
            />
          </Field>
          <Field label="Short description (optional)" htmlFor="topic-description">
            <Input
              id="topic-description"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              maxLength={200}
            />
          </Field>
          <fieldset>
            <legend className="mb-2 text-body-sm font-medium">Who gets it</legend>
            <label className="flex items-center gap-2 py-1 text-body">
              <input
                type="radio"
                name="topic-default"
                className="accent-accent"
                checked={mainNewsletter}
                onChange={() => setMainNewsletter(true)}
              />
              Every reader (your main newsletter)
            </label>
            <label className="flex items-center gap-2 py-1 text-body">
              <input
                type="radio"
                name="topic-default"
                className="accent-accent"
                checked={!mainNewsletter}
                onChange={() => setMainNewsletter(false)}
              />
              Only readers who ask for it
            </label>
            <p className="mt-1.5 text-body-sm text-muted">
              You cannot change this after the topic is made, because Resend does not allow it.
            </p>
          </fieldset>
          {add.isError ? <Problem>{problemText(add.error)}</Problem> : null}
          {add.isSuccess ? <Alert kind="success">Topic added.</Alert> : null}
          <div className="flex justify-end">
            <Button type="submit" disabled={add.isPending || name.trim() === ""}>
              {add.isPending ? "Adding the topic…" : "Add topic"}
            </Button>
          </div>
        </form>
      ) : null}
    </Block>
  );
}

export function EmailSending({ domain }: { domain: string }) {
  const settings = useQuery({ queryKey: ["settings"], queryFn: settingsApi.get });

  return (
    <div className="flex flex-col gap-6">
      <SectionHeader
        title="Email sending"
        description="AltPress sends your newsletter and sign-in emails through your own Resend account."
      />

      {settings.isPending ? (
        <>
          <p className="sr-only">Loading settings…</p>
          <Skeleton rows={3} />
        </>
      ) : null}
      {settings.isError ? (
        <Problem retry={() => settings.refetch()}>{problemText(settings.error)}</Problem>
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
