import { loadSendingConfig } from "@altpress/core";
import { createKeyRing } from "@altpress/crypto";
import { createDb } from "@altpress/db";
import {
  createResendProvider,
  createTestOutbox,
  EmailError,
  type EmailProvider,
  type TestOutbox,
} from "@altpress/email";

let outbox: TestOutbox | undefined;

/** The fake outbox. Throws unless ENV is "test", so a production site can never reach it. */
export function outboxFor(env: { ENV?: string }): TestOutbox {
  const checked = createTestOutbox(env);
  outbox ??= checked;
  return outbox;
}

function notSetUp(): EmailError {
  return new EmailError("provider_error", "Email is not set up yet. Add a Resend key in settings.");
}

/**
 * Sends through Resend with the key saved on the Email sending screen.
 * The key is read and decrypted for each send, and is not kept.
 */
function savedResend(env: Env, fetchFn: typeof fetch | undefined): EmailProvider {
  return {
    async send(message) {
      if (!env.MASTER_KEY) throw notSetUp();
      const config = await loadSendingConfig(
        createDb(env.DB),
        createKeyRing([{ version: 1, key: env.MASTER_KEY }]),
      );
      if (!config) throw notSetUp();
      await createResendProvider({ ...config, fetch: fetchFn }).send(message);
    },
  };
}

/**
 * `fetchFn` should be the ResendGate fetch, so every call is spaced under Resend's limit.
 * In tests (ENV=test) mail goes to the fake outbox and never leaves.
 */
export function emailFor(env: Env, fetchFn?: typeof fetch): EmailProvider {
  return env.ENV === "test" ? outboxFor(env) : savedResend(env, fetchFn);
}
