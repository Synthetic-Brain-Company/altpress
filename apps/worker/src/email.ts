import { createTestOutbox, EmailError, type EmailProvider, type TestOutbox } from "@altpress/email";

let outbox: TestOutbox | undefined;

/** The fake outbox. Throws unless ENV is "test", so a production site can never reach it. */
export function outboxFor(env: { ENV?: string }): TestOutbox {
  const checked = createTestOutbox(env);
  outbox ??= checked;
  return outbox;
}

// The Resend key is saved encrypted in D1 by the settings screen, which comes later.
// Until then a real site cannot send email, and says so.
const notSetUp: EmailProvider = {
  async send() {
    throw new EmailError(
      "provider_error",
      "Email is not set up yet. Add a Resend key in settings.",
    );
  },
};

export function emailFor(env: { ENV?: string }): EmailProvider {
  return env.ENV === "test" ? outboxFor(env) : notSetUp;
}
