/** Calls to /api/v1/settings. The browser sends the sign-in cookie. No key is ever kept here. */

export interface EmailSettings {
  connected: boolean;
  keyLastFour: string;
  fromName: string;
  fromAddress: string;
  postalAddress: string;
  segmentId: string;
  rules: { doubleOptIn: true; oneClickUnsubscribe: true; stopAfterHardBounce: true };
}

export interface EmailSettingsChange {
  fromName?: string;
  fromAddress?: string;
  postalAddress?: string;
  segmentId?: string;
}

/** The bot check (Cloudflare Turnstile) on the sign-up form. The secret key is never here, only its last 4 characters. */
export interface BotCheck {
  enabled: boolean;
  siteKey: string;
  secretLastFour: string;
}

/** Whether the Resend webhook signing secret is saved. The secret is never here, only its last 4 characters. */
export interface WebhookStatus {
  connected: boolean;
  secretLastFour: string;
}

export interface SiteDesign {
  /** The look readers see. */
  readerTheme: "margin" | "concrete";
  /** Older field. The reader site does not use it. */
  theme: "paper" | "column" | "ledger";
  accent: "indigo" | "teal" | "red" | "brown" | "ink";
  headings: "serif" | "sans";
  tagline: string;
  showSignup: boolean;
  showTopics: boolean;
  showReadingTime: boolean;
}

/** Google IDs and code for the reader site (D-142). Empty means off. Only the Owner can read this. */
export interface SiteCode {
  gaId: string;
  gtmId: string;
  head: string;
  bodyStart: string;
  bodyEnd: string;
}

export type AgentKeyScope =
  | "posts:read"
  | "drafts:write"
  | "media:write"
  | "publish:request"
  | "send:request"
  | "subscribers:count"
  | "subscribers:read"
  | "stats:read"
  | "approvals:read";

/** What the API says about a key. The secret is only in the answer to a new key. */
export interface AgentKey {
  id: string;
  name: string;
  lastFour: string;
  scopes: AgentKeyScope[];
  expiresAt: string | null;
  lastUsedAt: string | null;
  createdAt: string;
}

export interface NewAgentKeyInput {
  name: string;
  scopes: AgentKeyScope[];
  expiresAt: string | null;
}

export interface DomainRecord {
  purpose: string;
  type: string;
  name: string;
  value: string;
  status: string;
}

export interface SendingDomain {
  id: string;
  name: string;
  status: string;
  records: DomainRecord[];
}

export interface Segment {
  id: string;
  name: string;
}

/** An error from the API. `message` is plain text that is safe to show. */
export class ApiProblem extends Error {
  readonly code: string;
  readonly field: string | null;

  constructor(code: string, message: string, field: string | null) {
    super(message);
    this.name = "ApiProblem";
    this.code = code;
    this.field = field;
  }
}

export async function call<T>(
  path: string,
  init: RequestInit = {},
  base = "/api/v1/settings",
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${base}${path}`, {
      ...init,
      credentials: "same-origin",
      // A form sets its own content type (it has to carry the boundary). Everything else is JSON.
      // A caller may add headers of its own (an Idempotency-Key). They are kept.
      headers:
        init.body && !(init.body instanceof FormData)
          ? {
              ...(init.headers as Record<string, string> | undefined),
              "content-type": "application/json",
            }
          : (init.headers as Record<string, string> | undefined),
    });
  } catch {
    throw new ApiProblem(
      "network_error",
      "We could not reach the site. Check your connection, then try again.",
      null,
    );
  }
  if (response.status === 204) return undefined as T;
  if (response.ok) return (await response.json()) as T;

  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    // The answer was not JSON. The fallback below is used.
  }
  const details = (
    body as { error?: { code?: unknown; message?: unknown; field?: unknown } } | null
  )?.error;
  throw new ApiProblem(
    typeof details?.code === "string" ? details.code : "internal_error",
    typeof details?.message === "string"
      ? details.message
      : "Something went wrong on our side. Try again.",
    typeof details?.field === "string" ? details.field : null,
  );
}

/** The first-run state: the publication's name (empty until set), and whether the wizard is done. */
export interface SetupState {
  name: string;
  completed: boolean;
  resendConnected: boolean;
  resendLastFour: string;
}

export const settingsApi = {
  setup: async (): Promise<SetupState> => {
    const all = await call<{
      email: EmailSettings;
      site: { name: string };
      setup: { completed: boolean };
    }>("");
    return {
      name: all.site.name,
      completed: all.setup.completed,
      resendConnected: all.email.connected,
      resendLastFour: all.email.keyLastFour,
    };
  },
  saveSiteName: (name: string) =>
    call<unknown>("", { method: "PATCH", body: JSON.stringify({ site: { name } }) }),
  completeSetup: () =>
    call<unknown>("", { method: "PATCH", body: JSON.stringify({ setup: { completed: true } }) }),
  design: async () => (await call<{ design: SiteDesign }>("")).design,
  saveDesign: async (change: Partial<SiteDesign>) =>
    (
      await call<{ design: SiteDesign }>("", {
        method: "PATCH",
        body: JSON.stringify({ design: change }),
      })
    ).design,
  siteCode: async () => (await call<{ siteCode: SiteCode }>("")).siteCode,
  saveSiteCode: async (change: Partial<SiteCode>) =>
    (
      await call<{ siteCode: SiteCode }>("", {
        method: "PATCH",
        body: JSON.stringify({ siteCode: change }),
      })
    ).siteCode,
  get: async () => (await call<{ email: EmailSettings }>("")).email,
  saveEmail: async (change: EmailSettingsChange) =>
    (
      await call<{ email: EmailSettings }>("", {
        method: "PATCH",
        body: JSON.stringify({ email: change }),
      })
    ).email,
  saveKey: (apiKey: string) =>
    call<{ connected: boolean; keyLastFour: string }>("/email/resend-key", {
      method: "PUT",
      body: JSON.stringify({ apiKey }),
    }),
  webhook: () => call<WebhookStatus>("/email/webhook"),
  saveWebhook: (signingSecret: string) =>
    call<WebhookStatus>("/email/webhook", {
      method: "PUT",
      body: JSON.stringify({ signingSecret }),
    }),
  botCheck: async () => (await call<{ botCheck: BotCheck }>("")).botCheck,
  saveBotCheck: (siteKey: string, secretKey: string) =>
    call<BotCheck>("/bot-check", { method: "PUT", body: JSON.stringify({ siteKey, secretKey }) }),
  turnOffBotCheck: () => call<BotCheck>("/bot-check", { method: "DELETE" }),
  segments: async () => (await call<{ data: Segment[] }>("/email/segments")).data,
  domains: async () => (await call<{ data: SendingDomain[] }>("/email/domains")).data,
};

export const keysApi = {
  list: async () => (await call<{ data: AgentKey[] }>("", {}, "/api/v1/keys")).data,
  create: (input: NewAgentKeyInput) =>
    call<AgentKey & { secret: string }>(
      "",
      { method: "POST", body: JSON.stringify(input) },
      "/api/v1/keys",
    ),
  revoke: (id: string) =>
    call<void>(`/${encodeURIComponent(id)}`, { method: "DELETE" }, "/api/v1/keys"),
};
