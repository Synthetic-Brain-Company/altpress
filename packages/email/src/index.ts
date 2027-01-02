/** One email to one person. */
export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  html?: string;
  /** Extra mail headers, such as List-Unsubscribe. Resend takes them as a plain list of names and values. */
  headers?: Record<string, string>;
  /** Sent to Resend so a retry never makes a second email. */
  idempotencyKey: string;
}

/** The only way the app sends email. Every adapter implements this. */
export interface EmailProvider {
  send(message: EmailMessage): Promise<void>;
}

export type EmailErrorCode = "invalid_input" | "provider_error" | "invalid_key" | "send_only_key";

/**
 * A send failed. The message never holds the key, the address or the text of the email,
 * so it is safe to log.
 */
export class EmailError extends Error {
  readonly code: EmailErrorCode;
  /** True when trying again later may work (rate limit, outage, network). */
  readonly retryable: boolean;
  /** The HTTP status from the provider, or null when there was no answer. */
  readonly status: number | null;

  constructor(
    code: EmailErrorCode,
    message: string,
    retryable = false,
    status: number | null = null,
  ) {
    super(message);
    this.name = "EmailError";
    this.code = code;
    this.retryable = retryable;
    this.status = status;
  }
}

/** A provider that keeps messages in memory. For tests only. */
export interface TestOutbox extends EmailProvider {
  readonly messages: readonly EmailMessage[];
  clear(): void;
}

/** Throws unless `ENV` is exactly "test", so production cannot use the fake outbox. */
export function createTestOutbox(env: { ENV?: string }): TestOutbox {
  if (env.ENV !== "test") {
    throw new EmailError("invalid_input", "The test outbox works only when ENV=test.");
  }
  const messages: EmailMessage[] = [];
  return {
    messages,
    async send(message) {
      messages.push({ ...message });
    },
    clear() {
      messages.length = 0;
    },
  };
}

export interface ResendOptions {
  apiKey: string;
  /** For example "Writer <hello@example.com>". Must be on a domain verified in Resend. */
  from: string;
  /**
   * How to reach Resend. The Worker passes a function that goes through the ResendGate
   * Durable Object, because Resend allows 10 requests a second per account.
   */
  fetch?: typeof fetch;
}

const RESEND_URL = "https://api.resend.com/emails";

export function createResendProvider(options: ResendOptions): EmailProvider {
  if (!options.apiKey)
    throw new EmailError("invalid_input", "A Resend key is needed to send email.");
  if (!options.from)
    throw new EmailError("invalid_input", "A sender address is needed to send email.");
  const { apiKey, from } = options;
  const fetchFn = options.fetch ?? fetch;

  return {
    async send(message) {
      if (!message.idempotencyKey) {
        throw new EmailError("invalid_input", "Every email needs an idempotency key.");
      }
      let response: Response;
      try {
        response = await fetchFn(RESEND_URL, {
          method: "POST",
          headers: {
            authorization: `Bearer ${apiKey}`,
            "content-type": "application/json",
            "idempotency-key": message.idempotencyKey,
          },
          body: JSON.stringify({
            from,
            to: [message.to],
            subject: message.subject,
            text: message.text,
            ...(message.html ? { html: message.html } : {}),
            ...(message.headers ? { headers: message.headers } : {}),
          }),
        });
      } catch {
        throw new EmailError("provider_error", "Could not reach Resend. Try again later.", true);
      }
      if (!response.ok) {
        const retryable = response.status === 429 || response.status >= 500;
        throw new EmailError(
          "provider_error",
          retryable
            ? `Resend could not take the email right now (status ${response.status}). Try again later.`
            : `Resend refused the email (status ${response.status}). Check the key and the sender address.`,
          retryable,
          response.status,
        );
      }
    },
  };
}

export {
  type BroadcastInput,
  createResendAdmin,
  createResendBroadcasts,
  type DomainRecord,
  type ResendAdmin,
  type ResendBroadcasts,
  type ResendDomain,
  type ResendSegment,
} from "./resend-admin";
export { type NewsletterParts, newsletterFrame } from "./templates/newsletter";
export { renderTransactional, type TransactionalInput } from "./templates/transactional";
