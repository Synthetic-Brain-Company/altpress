import { afterEach, describe, expect, it, vi } from "vitest";
import {
  canCancel,
  emailedNote,
  issueStatusView,
  issuesApi,
  issueWhen,
  retryConfirmLabel,
  retryLabel,
} from "./issues";

const NOW = new Date("2026-12-16T10:00:00.000Z");
const LATER = "2026-12-17T10:00:00.000Z";
const EARLIER = "2026-12-15T10:00:00.000Z";

afterEach(() => vi.unstubAllGlobals());

describe("what a scheduled and a cancelled send look like", () => {
  it("a send that waits for its time says Scheduled, even after the run marked it sending", () => {
    expect(issueStatusView({ status: "sending", scheduledFor: LATER }, NOW)).toEqual({
      label: "Scheduled",
      tone: "waiting",
    });
    expect(issueStatusView({ status: "sending", scheduledFor: EARLIER }, NOW).label).toBe(
      "Sending",
    );
    expect(issueStatusView({ status: "sending", scheduledFor: null }, NOW).label).toBe("Sending");
  });

  it("a cancelled send has its own word and tone, and a note", () => {
    expect(issueStatusView({ status: "cancelled", scheduledFor: LATER }, NOW)).toEqual({
      label: "Cancelled",
      tone: "stopped",
    });
    expect(emailedNote({ status: "cancelled", recipientCount: null })).toBe("Email was cancelled");
  });

  it("says when a waiting send goes out, whether it is queued or sending", () => {
    const base = { scheduledFor: LATER, sentAt: null, createdAt: EARLIER };
    expect(issueWhen({ ...base, status: "queued" }, NOW, "UTC")).toMatch(/^Goes out /);
    expect(issueWhen({ ...base, status: "sending" }, NOW, "UTC")).toMatch(/^Goes out /);
    expect(issueWhen({ ...base, status: "cancelled" }, NOW, "UTC")).toMatch(/^Asked /);
  });
});

describe("which buttons a row gets", () => {
  it("offers Cancel send only to a send that waits for a time in the future", () => {
    expect(canCancel({ status: "queued", scheduledFor: LATER }, NOW)).toBe(true);
    expect(canCancel({ status: "sending", scheduledFor: LATER }, NOW)).toBe(true);
    expect(canCancel({ status: "sending", scheduledFor: null }, NOW)).toBe(false);
    expect(canCancel({ status: "queued", scheduledFor: EARLIER }, NOW)).toBe(false);
    expect(canCancel({ status: "sent", scheduledFor: LATER }, NOW)).toBe(false);
    expect(canCancel({ status: "failed", scheduledFor: LATER }, NOW)).toBe(false);
    expect(canCancel({ status: "cancelled", scheduledFor: LATER }, NOW)).toBe(false);
  });

  it("offers Try again to a failed send and Send again to a cancelled one", () => {
    expect(retryLabel({ status: "failed" })).toBe("Try again");
    expect(retryLabel({ status: "cancelled" })).toBe("Send again");
    expect(retryLabel({ status: "queued" })).toBeNull();
    expect(retryLabel({ status: "sending" })).toBeNull();
    expect(retryLabel({ status: "sent" })).toBeNull();
  });

  it("the confirm button says who gets it and when", () => {
    expect(retryConfirmLabel(4210, { scheduledFor: null }, NOW)).toBe("Send to 4,210 readers now");
    expect(retryConfirmLabel(1, { scheduledFor: EARLIER }, NOW)).toBe("Send to 1 reader now");
    expect(retryConfirmLabel(3, { scheduledFor: LATER }, NOW, "UTC")).toMatch(
      /^Send to 3 readers on .+/,
    );
  });
});

describe("issuesApi.cancel and retry", () => {
  it("post to the issue's own address with a JSON body", async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
      calls.push({ url, init });
      return new Response(JSON.stringify({ id: "iss_1" }), { status: 200 });
    });
    await issuesApi.cancel("iss_1");
    await issuesApi.retry("iss_1");
    expect(calls.map((call) => call.url)).toEqual([
      "/api/v1/issues/iss_1/cancel",
      "/api/v1/issues/iss_1/retry",
    ]);
    for (const call of calls) {
      expect(call.init.method).toBe("POST");
      expect(call.init.body).toBe("{}");
    }
  });

  it("passes on the words of a refusal", async () => {
    vi.stubGlobal(
      "fetch",
      async () =>
        new Response(
          JSON.stringify({
            error: {
              code: "conflict",
              message: "The email is already going out, so it cannot be cancelled.",
              field: null,
            },
          }),
          { status: 409 },
        ),
    );
    await expect(issuesApi.cancel("iss_1")).rejects.toMatchObject({
      code: "conflict",
      message: "The email is already going out, so it cannot be cancelled.",
    });
  });
});
