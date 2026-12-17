/** Calls to /api/v1/settings. The browser sends the sign-in cookie. No key is ever kept here. */

export interface EmailSettings {
  connected: boolean;
  keyLastFour: string;
  fromName: string;
  fromAddress: string;
  segmentId: string;
  rules: { doubleOptIn: true; oneClickUnsubscribe: true; stopAfterHardBounce: true };
}

export interface EmailSettingsChange {
  fromName?: string;
  fromAddress?: string;
  segmentId?: string;
}

export interface SiteDesign {
  theme: "paper" | "column" | "ledger";
  accent: "indigo" | "teal" | "red" | "brown" | "ink";
  headings: "serif" | "sans";
  tagline: string;
  showSignup: boolean;
  showTopics: boolean;
  showReadingTime: boolean;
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

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api/v1/settings${path}`, {
      ...init,
      credentials: "same-origin",
      headers: init.body ? { "content-type": "application/json" } : undefined,
    });
  } catch {
    throw new ApiProblem(
      "network_error",
      "We could not reach the site. Check your connection, then try again.",
      null,
    );
  }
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

export const settingsApi = {
  design: async () => (await call<{ design: SiteDesign }>("")).design,
  saveDesign: async (change: Partial<SiteDesign>) =>
    (
      await call<{ design: SiteDesign }>("", {
        method: "PATCH",
        body: JSON.stringify({ design: change }),
      })
    ).design,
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
  segments: async () => (await call<{ data: Segment[] }>("/email/segments")).data,
  domains: async () => (await call<{ data: SendingDomain[] }>("/email/domains")).data,
};
