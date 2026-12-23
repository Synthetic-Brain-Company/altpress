import { EmailError } from "./index";

const BASE = "https://api.resend.com";
const PAGE_LIMIT = 100;
const ID_PATTERN = /^[A-Za-z0-9_-]+$/;

export interface ResendDomain {
  id: string;
  name: string;
  status: string;
}

/** One DNS record the owner must add so Resend can send for the domain. */
export interface DomainRecord {
  /** What the record is for: "SPF", "DKIM" or "DMARC". */
  purpose: string;
  type: string;
  name: string;
  value: string;
  status: string;
}

export interface ResendSegment {
  id: string;
  name: string;
}

export interface ResendAdmin {
  /** Throws an `EmailError` if the key is wrong or can only send. */
  checkKey(): Promise<void>;
  listDomains(): Promise<ResendDomain[]>;
  getDomainRecords(domainId: string): Promise<DomainRecord[]>;
  listSegments(): Promise<ResendSegment[]>;
  /**
   * Makes the contact in Resend and puts it in the segment. Safe to run twice: a contact that
   * already exists is only added to the segment. It never changes whether the person
   * unsubscribed in Resend.
   */
  addContact(email: string, segmentId: string): Promise<void>;
  /**
   * Makes a topic in Resend and returns its ID. Resend cannot change `defaultSubscription` later,
   * and a second call makes a second topic, so the caller must not retry it.
   */
  createTopic(input: TopicInput): Promise<string>;
  /**
   * Removes the contact from Resend (erasing a reader). A contact that is not there counts as
   * removed, so the call is safe to run twice.
   */
  deleteContact(email: string): Promise<void>;
}

export interface TopicInput {
  /** Resend allows 50 characters. */
  name: string;
  /** Resend allows 200 characters. */
  description: string;
  /** `opt_in`: every reader gets it. `opt_out`: only readers who ask. */
  defaultSubscription: "opt_in" | "opt_out";
}

function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};
}

function asText(value: unknown): string {
  return typeof value === "string" ? value : "";
}

/**
 * One call to Resend. Pass the gate's fetch from the Worker, because Resend allows 10 requests a
 * second per account. Errors never hold the key.
 */
function createCall(options: { apiKey: string; fetch?: typeof fetch }) {
  const fetchFn = options.fetch ?? fetch;

  async function call(
    method: "GET" | "POST" | "DELETE",
    path: string,
    payload?: unknown,
  ): Promise<unknown> {
    let response: Response;
    try {
      response = await fetchFn(`${BASE}${path}`, {
        method,
        headers: {
          authorization: `Bearer ${options.apiKey}`,
          ...(payload === undefined ? {} : { "content-type": "application/json" }),
        },
        ...(payload === undefined ? {} : { body: JSON.stringify(payload) }),
      });
    } catch {
      throw new EmailError("provider_error", "Could not reach Resend. Try again later.", true);
    }
    if (response.ok) {
      try {
        return await response.json();
      } catch {
        throw new EmailError("provider_error", "Resend sent an answer we could not read.", true);
      }
    }
    const body = asRecord(await response.json().catch(() => null));
    if (response.status === 401 || response.status === 403) {
      // Resend names a send-only key "restricted_api_key". The key is real but cannot read domains.
      if (asText(body.name) === "restricted_api_key") {
        throw new EmailError(
          "send_only_key",
          "This key can only send email. Create a key with full access in Resend and paste it here.",
          false,
          response.status,
        );
      }
      throw new EmailError(
        "invalid_key",
        "Resend does not accept this key. Check that you copied all of it.",
        false,
        response.status,
      );
    }
    const retryable = response.status === 429 || response.status >= 500;
    throw new EmailError(
      "provider_error",
      retryable
        ? `Resend could not answer right now (status ${response.status}). Try again later.`
        : `Resend refused the request (status ${response.status}).`,
      retryable,
      response.status,
    );
  }

  return call;
}

/** Calls to Resend for the settings screen and for new contacts. */
export function createResendAdmin(options: { apiKey: string; fetch?: typeof fetch }): ResendAdmin {
  const call = createCall(options);
  const get = (path: string) => call("GET", path);

  function items(body: unknown): Record<string, unknown>[] {
    const data = asRecord(body).data;
    return Array.isArray(data) ? data.map(asRecord) : [];
  }

  return {
    async checkKey() {
      await get("/domains?limit=1");
    },
    async listDomains() {
      const body = await get(`/domains?limit=${PAGE_LIMIT}`);
      return items(body).map((item) => ({
        id: asText(item.id),
        name: asText(item.name),
        status: asText(item.status),
      }));
    },
    async getDomainRecords(domainId) {
      if (!ID_PATTERN.test(domainId)) {
        throw new EmailError("invalid_input", "That domain ID is not valid.");
      }
      const body = asRecord(await get(`/domains/${domainId}`));
      const records = Array.isArray(body.records) ? body.records.map(asRecord) : [];
      return records.map((item) => ({
        purpose: asText(item.record),
        type: asText(item.type),
        name: asText(item.name),
        value: asText(item.value),
        status: asText(item.status),
      }));
    },
    async addContact(email, segmentId) {
      if (!ID_PATTERN.test(segmentId)) {
        throw new EmailError("invalid_input", "That segment ID is not valid.");
      }
      try {
        await call("POST", "/contacts", { email, segments: [{ id: segmentId }] });
      } catch (error) {
        // Resend answers 409 when the contact is already there. Then it only needs the segment.
        if (!(error instanceof EmailError) || error.status !== 409) throw error;
        await call("POST", `/contacts/${encodeURIComponent(email)}/segments/${segmentId}`);
      }
    },
    async deleteContact(email) {
      try {
        await call("DELETE", `/contacts/${encodeURIComponent(email)}`);
      } catch (error) {
        if (!(error instanceof EmailError) || error.status !== 404) throw error;
      }
    },
    async createTopic(input) {
      const body = asRecord(
        await call("POST", "/topics", {
          name: input.name,
          description: input.description,
          default_subscription: input.defaultSubscription,
          // Private topics show on the preference page only to readers who already have them.
          // Public means every reader can see it and choose it.
          visibility: "public",
        }),
      );
      const id = asText(body.id);
      if (!ID_PATTERN.test(id)) {
        throw new EmailError("provider_error", "Resend sent an answer we could not read.", true);
      }
      return id;
    },
    async listSegments() {
      const body = await get(`/segments?limit=${PAGE_LIMIT}`);
      return items(body).map((item) => ({ id: asText(item.id), name: asText(item.name) }));
    },
  };
}

export interface BroadcastInput {
  segmentId: string;
  /** The Resend topic. Resend checks each reader's choice for it. Left out, Resend ignores topics. */
  topicId?: string;
  /** `Name <address>` or just the address. */
  from: string;
  subject: string;
  html: string;
  text: string;
  /** Only for our own reference in the Resend dashboard. */
  name: string;
}

/** The three calls that send a newsletter. They are kept apart from `ResendAdmin` on purpose. */
export interface ResendBroadcasts {
  /** Makes a draft broadcast. It sends nothing. Returns its ID. */
  createBroadcast(input: BroadcastInput): Promise<string>;
  /** Sends a draft broadcast now. Calling it twice is the caller's mistake: use `getBroadcastStatus` first when unsure. */
  sendBroadcast(id: string): Promise<void>;
  /** `draft` means nothing has gone out. Any other word means Resend has taken it. */
  getBroadcastStatus(id: string): Promise<string>;
}

export function createResendBroadcasts(options: {
  apiKey: string;
  fetch?: typeof fetch;
}): ResendBroadcasts {
  const call = createCall(options);
  function checkedId(id: string): string {
    if (!ID_PATTERN.test(id)) throw new EmailError("invalid_input", "That ID is not valid.");
    return id;
  }
  return {
    async createBroadcast(input) {
      checkedId(input.segmentId);
      if (input.topicId !== undefined) checkedId(input.topicId);
      const body = asRecord(
        await call("POST", "/broadcasts", {
          segment_id: input.segmentId,
          ...(input.topicId === undefined ? {} : { topic_id: input.topicId }),
          from: input.from,
          subject: input.subject,
          html: input.html,
          text: input.text,
          name: input.name,
        }),
      );
      const id = asText(body.id);
      if (!ID_PATTERN.test(id)) {
        throw new EmailError("provider_error", "Resend sent an answer we could not read.", true);
      }
      return id;
    },
    async sendBroadcast(id) {
      await call("POST", `/broadcasts/${checkedId(id)}/send`, {});
    },
    async getBroadcastStatus(id) {
      const body = asRecord(await call("GET", `/broadcasts/${checkedId(id)}`));
      return asText(body.status);
    },
  };
}
