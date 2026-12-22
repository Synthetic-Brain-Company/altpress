import { describe, expect, it } from "vitest";
import { WEBHOOK_EVENTS, webhookUrl } from "./email-sending";

describe("webhookUrl", () => {
  it("adds the webhook path to the site address", () => {
    expect(webhookUrl("https://news.example.test")).toBe(
      "https://news.example.test/webhooks/resend",
    );
  });

  it("does not double the slash", () => {
    expect(webhookUrl("https://news.example.test/")).toBe(
      "https://news.example.test/webhooks/resend",
    );
    expect(webhookUrl("https://news.example.test//")).toBe(
      "https://news.example.test/webhooks/resend",
    );
  });
});

describe("WEBHOOK_EVENTS", () => {
  it("lists the three events the server acts on", () => {
    expect([...WEBHOOK_EVENTS]).toEqual(["email.bounced", "email.complained", "contact.updated"]);
  });
});
