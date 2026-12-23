import { describe, expect, it } from "vitest";
import { looksLikeMachine, MIN_SECONDS_AFTER_SEND } from "../src/click-filter";

const SENT = new Date("2026-12-23T08:00:00.000Z");
const later = (seconds: number) => new Date(SENT.getTime() + seconds * 1000);
const person = {
  method: "GET",
  userAgent:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148",
  network: 55836,
  sentAt: SENT,
  now: later(600),
};

describe("looksLikeMachine", () => {
  it("lets an ordinary reader through", () => {
    expect(looksLikeMachine(person)).toBe(false);
  });

  it("filters a check that is not a plain GET", () => {
    expect(looksLikeMachine({ ...person, method: "HEAD" })).toBe(true);
    expect(looksLikeMachine({ ...person, method: "POST" })).toBe(true);
  });

  it("filters scanners by the name they give, in any letter case", () => {
    for (const userAgent of [
      "Mozilla/5.0 (compatible; Googlebot/2.1)",
      "curl/8.4.0",
      "python-requests/2.31",
      "Go-http-client/2.0",
      "Mozilla/5.0 HeadlessChrome/120.0",
      "Mozilla/5.0 (Windows NT 10.0) Microsoft Office Word 2016",
      "PROOFPOINT URL DEFENSE",
      "Barracuda Sentinel",
    ]) {
      expect(looksLikeMachine({ ...person, userAgent })).toBe(true);
    }
  });

  it("filters a request with no browser name", () => {
    expect(looksLikeMachine({ ...person, userAgent: null })).toBe(true);
    expect(looksLikeMachine({ ...person, userAgent: "" })).toBe(true);
  });

  it("filters data-centre networks, and lets a home network through", () => {
    for (const network of [16509, 14618, 8075, 396982, 14061, 16276, 24940]) {
      expect(looksLikeMachine({ ...person, network })).toBe(true);
    }
    expect(looksLikeMachine({ ...person, network: null })).toBe(false);
  });

  it("filters a click before the send finished, and in the first seconds after", () => {
    expect(looksLikeMachine({ ...person, sentAt: null })).toBe(true);
    expect(looksLikeMachine({ ...person, now: later(0) })).toBe(true);
    expect(looksLikeMachine({ ...person, now: later(MIN_SECONDS_AFTER_SEND - 1) })).toBe(true);
    expect(looksLikeMachine({ ...person, now: later(MIN_SECONDS_AFTER_SEND) })).toBe(false);
  });
});
