import { afterEach, describe, expect, it, vi } from "vitest";
import {
  anyOpen,
  emailedNote,
  ISSUES_PAGE_SIZE,
  issueStatusView,
  issuesApi,
  issueWhen,
  readersLabel,
  sendButtonLabel,
} from "./issues";

const NOW = new Date("2026-12-16T10:00:00.000Z");
const LATER = "2026-12-17T10:00:00.000Z";
const EARLIER = "2026-12-15T10:00:00.000Z";

afterEach(() => vi.unstubAllGlobals());

function stubFetch(body: unknown, status = 200) {
  const calls: { url: string; init: RequestInit }[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
    calls.push({ url, init });
    return new Response(JSON.stringify(body), { status });
  });
  return calls;
}

describe("issueStatusView", () => {
  it("gives every status a word and a tone", () => {
    expect(issueStatusView({ status: "queued", scheduledFor: null }, NOW)).toEqual({
      label: "Waiting to send",
      tone: "waiting",
    });
    expect(issueStatusView({ status: "queued", scheduledFor: LATER }, NOW)).toEqual({
      label: "Scheduled",
      tone: "waiting",
    });
    expect(issueStatusView({ status: "queued", scheduledFor: EARLIER }, NOW).label).toBe(
      "Waiting to send",
    );
    expect(issueStatusView({ status: "sending", scheduledFor: null })).toEqual({
      label: "Sending",
      tone: "working",
    });
    expect(issueStatusView({ status: "sent", scheduledFor: null })).toEqual({
      label: "Sent",
      tone: "good",
    });
    expect(issueStatusView({ status: "failed", scheduledFor: null })).toEqual({
      label: "Failed",
      tone: "bad",
    });
  });
});

describe("issueWhen", () => {
  const base = { scheduledFor: null, sentAt: null, createdAt: EARLIER };
  it("says when it was sent, when it goes out, or when it was asked for", () => {
    expect(issueWhen({ ...base, status: "sent", sentAt: EARLIER }, NOW, "UTC")).toMatch(/^Sent /);
    expect(issueWhen({ ...base, status: "queued", scheduledFor: LATER }, NOW, "UTC")).toMatch(
      /^Goes out /,
    );
    expect(issueWhen({ ...base, status: "queued" }, NOW, "UTC")).toMatch(/^Asked /);
    expect(issueWhen({ ...base, status: "failed", scheduledFor: LATER }, NOW, "UTC")).toMatch(
      /^Asked /,
    );
    // A send time that has already passed is not a promise any more.
    expect(issueWhen({ ...base, status: "queued", scheduledFor: EARLIER }, NOW, "UTC")).toMatch(
      /^Asked /,
    );
    expect(issueWhen({ ...base, status: "sent", sentAt: null }, NOW, "UTC")).toMatch(/^Asked /);
  });
});

describe("the words on the buttons and notes", () => {
  it("counts readers in the singular and with thousands separators", () => {
    expect(readersLabel(1)).toBe("1 reader");
    expect(readersLabel(0)).toBe("0 readers");
    expect(readersLabel(4210)).toBe("4,210 readers");
  });

  it("names the action and the count", () => {
    expect(sendButtonLabel(4210, null)).toBe("Send to 4,210 readers");
    expect(sendButtonLabel(1, null)).toBe("Send to 1 reader");
    expect(sendButtonLabel(4210, "Wed 16 Dec, 7:00 AM")).toBe("Schedule for 4,210 readers");
  });

  it("says where an emailed post stands", () => {
    expect(emailedNote({ status: "queued", recipientCount: null })).toBe(
      "Email is waiting to go out",
    );
    expect(emailedNote({ status: "sending", recipientCount: null })).toBe("Email is going out");
    expect(emailedNote({ status: "sent", recipientCount: 3 })).toBe("Emailed to 3 readers");
    expect(emailedNote({ status: "sent", recipientCount: null })).toBe("Emailed to your readers");
    expect(emailedNote({ status: "failed", recipientCount: null })).toBe("Email failed");
  });

  it("keeps looking while a send is on its way", () => {
    expect(anyOpen([{ status: "sent" }, { status: "failed" }])).toBe(false);
    expect(anyOpen([{ status: "sent" }, { status: "queued" }])).toBe(true);
    expect(anyOpen([{ status: "sending" }])).toBe(true);
    expect(anyOpen([])).toBe(false);
  });
});

describe("issuesApi", () => {
  it("lists a page with its size and cursor", async () => {
    const calls = stubFetch({ data: [], nextCursor: null });
    await issuesApi.list(null);
    await issuesApi.list("abc");
    expect(calls[0]?.url).toBe(`/api/v1/issues?limit=${ISSUES_PAGE_SIZE}`);
    expect(calls[1]?.url).toBe(`/api/v1/issues?limit=${ISSUES_PAGE_SIZE}&cursor=abc`);
  });

  it("finds the issue of one post, or null", async () => {
    const item = { id: "iss_1", postId: "pst_1" };
    const calls = stubFetch({ data: [item], nextCursor: null });
    expect(await issuesApi.forPost("pst_1")).toEqual(item);
    expect(calls[0]?.url).toBe("/api/v1/issues?postId=pst_1&limit=1");
    stubFetch({ data: [], nextCursor: null });
    expect(await issuesApi.forPost("pst_2")).toBeNull();
  });

  it("sends with a JSON body, with a time only when there is one", async () => {
    const calls = stubFetch({ id: "iss_1" }, 201);
    await issuesApi.send("pst_1");
    await issuesApi.send("pst_1", "2026-12-17T10:00:00.000Z");
    expect(calls[0]?.url).toBe("/api/v1/issues");
    expect(calls[0]?.init.method).toBe("POST");
    expect(JSON.parse(String(calls[0]?.init.body))).toEqual({ postId: "pst_1" });
    expect(JSON.parse(String(calls[1]?.init.body))).toEqual({
      postId: "pst_1",
      scheduledAt: "2026-12-17T10:00:00.000Z",
    });
  });

  it("passes on the words of a refusal", async () => {
    stubFetch(
      { error: { code: "conflict", message: "This post was already emailed.", field: null } },
      409,
    );
    await expect(issuesApi.send("pst_1")).rejects.toMatchObject({
      code: "conflict",
      message: "This post was already emailed.",
    });
  });
});
