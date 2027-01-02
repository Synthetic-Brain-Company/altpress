import { describe, expect, it } from "vitest";
import type { Approval } from "./approvals";
import {
  greeting,
  lastSendCard,
  needsYou,
  type SetupFacts,
  setupPercent,
  setupSteps,
  subline,
  tiles,
} from "./home";
import type { IssueItem } from "./issues";
import type { PostItem } from "./posts";

const NOW = new Date("2026-12-15T10:00:00Z");

function post(over: Partial<PostItem>): PostItem {
  return {
    id: "pst_a",
    kind: "post",
    title: "A title",
    subtitle: "",
    slug: "a-title",
    status: "draft",
    delivery: "none",
    createdBy: "person",
    seoTitle: "",
    seoDescription: "",
    emailSubject: "",
    emailPreview: "",
    tags: [],
    category: null,
    cover: null,
    author: null,
    scheduledAt: null,
    publishedAt: null,
    createdAt: "2026-12-14T08:00:00Z",
    updatedAt: "2026-12-15T09:52:00Z",
    ...over,
  };
}

function approval(id: string, over: Partial<Approval> = {}): Approval {
  return {
    id,
    kind: "posts.publish",
    status: "waiting",
    targetType: "post",
    targetId: "pst_a",
    title: "Publish Gold at 1.3 lakh",
    willHappen: "It goes live.",
    preview: "",
    requestedBy: { type: "agent_key", id: "key_a", name: "Writer bot" },
    scheduledFor: null,
    decidedAt: null,
    createdAt: "2026-12-15T09:00:00Z",
    expiresAt: "2026-12-22T09:00:00Z",
    ...over,
  };
}

describe("greeting", () => {
  it("follows the hour and uses the first name only", () => {
    const at = (h: number) => new Date(2026, 11, 15, h, 0);
    expect(greeting("Kavya Menon", at(8))).toBe("Good morning, Kavya");
    expect(greeting("Kavya Menon", at(12))).toBe("Good afternoon, Kavya");
    expect(greeting("Kavya", at(18))).toBe("Good evening, Kavya");
  });

  it("drops the name when there is none", () => {
    expect(greeting("  ", new Date(2026, 11, 15, 8))).toBe("Good morning");
    expect(greeting(null, new Date(2026, 11, 15, 8))).toBe("Good morning");
  });
});

describe("subline", () => {
  it("says what goes out next", () => {
    const next = post({ status: "scheduled", scheduledAt: "2026-12-16T07:00:00Z" });
    expect(subline(next, NOW, "UTC")).toBe(
      'Tuesday 15 December. Next out: "A title", Wed 16 Dec, 7:00 AM.',
    );
  });

  it("says so when nothing is scheduled", () => {
    expect(subline(null, NOW, "UTC")).toBe("Tuesday 15 December. Nothing is scheduled to go out.");
  });
});

function issue(over: Partial<IssueItem>): IssueItem {
  return {
    id: "iss_1",
    postId: "pst_a",
    postTitle: "Why Delhi rents jump every March",
    status: "sent",
    scheduledFor: null,
    sentAt: "2026-12-09T07:00:00Z",
    recipientCount: 4180,
    failure: "",
    delivery: { delivered: 4168, bounced: 3, complained: 1 },
    clicks: { counted: 612, filtered: 40 },
    createdAt: "2026-12-08T10:00:00Z",
    ...over,
  };
}

const COUNTS = { all: 9, draft: 4, scheduled: 1, published: 4 };

describe("tiles", () => {
  it("shows readers first, then posts, requests and the last send", () => {
    expect(
      tiles({
        counts: COUNTS,
        waiting: 3,
        readers: { confirmed: 4210, pending: 12 },
        lastSend: issue({}),
      }),
    ).toEqual([
      { label: "Subscribers", value: "4,210", note: "12 waiting to confirm" },
      { label: "Published", value: "4", note: "4 drafts, 1 scheduled" },
      { label: "Waiting for your OK", value: "3", note: "Requests from agents" },
      { label: "Delivered, last send", value: "99.7%", note: "3 bounced, 1 marked as spam" },
    ]);
  });

  it("leaves the reader tiles out for someone who cannot see readers", () => {
    const list = tiles({ counts: COUNTS, waiting: 0, readers: null, lastSend: null });
    expect(list.map((tile) => tile.label)).toEqual(["Published", "Waiting for your OK"]);
    expect(list[1]).toMatchObject({ value: "0", note: "Nothing is waiting" });
  });

  it("says so when nothing was sent, or Resend has not reported yet", () => {
    const base = { counts: COUNTS, waiting: 0, readers: { confirmed: 1, pending: 0 } };
    const none = tiles({ ...base, lastSend: null }).at(-1);
    expect(none).toEqual({ label: "Delivered, last send", value: "–", note: "Nothing sent yet" });
    const wait = tiles({
      ...base,
      lastSend: issue({ delivery: { delivered: 0, bounced: 0, complained: 0 } }),
    }).at(-1);
    expect(wait).toEqual({
      label: "Delivered, last send",
      value: "–",
      note: "No report from Resend yet",
    });
  });

  it("says one reader, one draft and one bounce in the singular", () => {
    const list = tiles({
      counts: { all: 2, draft: 1, scheduled: 0, published: 1 },
      waiting: 0,
      readers: { confirmed: 1, pending: 1 },
      lastSend: issue({ recipientCount: 1, delivery: { delivered: 0, bounced: 1, complained: 0 } }),
    });
    expect(list[0]?.note).toBe("1 waiting to confirm");
    expect(list[1]?.note).toBe("1 draft, 0 scheduled");
    expect(list[3]?.note).toBe("1 bounced");
  });
});

describe("lastSendCard", () => {
  it("carries the issue ID, so the card can link to its report", () => {
    expect(lastSendCard(issue({ id: "iss_report" }), NOW, "UTC")?.issueId).toBe("iss_report");
  });

  it("names the post and the day, with four numbers", () => {
    const card = lastSendCard(issue({}), NOW, "UTC");
    expect(card?.title).toBe("Last send: Why Delhi rents jump every March");
    expect(card?.when).toBe("Sent Wed 9 Dec, 7:00 AM to 4,180 readers");
    expect(card?.stats).toEqual([
      { label: "Delivered", value: "4,168", note: "99.7%" },
      { label: "Bounced", value: "3", note: "0.1%" },
      { label: "Marked as spam", value: "1", note: "0.0%" },
      { label: "Link clicks", value: "612", note: "counted" },
    ]);
    expect(card?.scannerNote).toBe("40 more clicks look like a mail scanner and are not counted.");
  });

  it("has no scanner note when no click was filtered, and dashes when Resend has not reported", () => {
    const card = lastSendCard(
      issue({ clicks: { counted: 1, filtered: 0 }, delivery: undefined }),
      NOW,
      "UTC",
    );
    expect(card?.scannerNote).toBeNull();
    expect(card?.stats[0]).toEqual({ label: "Delivered", value: "–", note: "" });
    expect(card?.stats[3]).toEqual({ label: "Link clicks", value: "1", note: "counted" });
  });

  it("gives nothing for no issue, or for one that was not sent", () => {
    expect(lastSendCard(null, NOW, "UTC")).toBeNull();
    expect(lastSendCard(issue({ status: "failed", sentAt: null }), NOW, "UTC")).toBeNull();
  });
});

describe("needsYou", () => {
  it("puts requests before drafts and says who asked", () => {
    const rows = needsYou([approval("apr_1")], [post({ id: "pst_b" })], NOW, "UTC");
    expect(rows.map((row) => row.kind)).toEqual(["approval", "draft"]);
    expect(rows[0]).toMatchObject({
      title: "Publish Gold at 1.3 lakh",
      button: "Review",
      postId: null,
    });
    expect(rows[0]?.note).toContain("Agent key: Writer bot");
    expect(rows[1]).toMatchObject({ button: "Keep writing", postId: "pst_b" });
    expect(rows[1]?.note).toBe("Edited 8 min ago.");
  });

  it("marks a draft that an agent wrote", () => {
    const [row] = needsYou([], [post({ createdBy: "agent" })], NOW, "UTC");
    expect(row).toMatchObject({ kind: "agent-draft", button: "Open" });
    expect(row?.note.startsWith("An agent wrote this draft.")).toBe(true);
  });

  it("names a draft with no title", () => {
    const [row] = needsYou([], [post({ title: "  " })], NOW, "UTC");
    expect(row?.title).toBe("Untitled draft");
  });

  it("shows no more than five rows, and keeps requests first", () => {
    const requests = ["1", "2", "3"].map((n) => approval(`apr_${n}`));
    const drafts = ["a", "b", "c", "d"].map((n) => post({ id: `pst_${n}` }));
    const rows = needsYou(requests, drafts, NOW, "UTC");
    expect(rows).toHaveLength(5);
    expect(rows.filter((row) => row.kind === "approval")).toHaveLength(3);
    expect(needsYou([], [], NOW)).toEqual([]);
  });
});

describe("setupSteps", () => {
  const all: SetupFacts = { name: "Small Print", resendConnected: true, keyCount: 1, published: 2 };

  it("marks each step by what is true", () => {
    expect(setupSteps(all).every((step) => step.done)).toBe(true);
    const none = setupSteps({ name: "", resendConnected: false, keyCount: 0, published: 0 });
    expect(none.map((step) => step.done)).toEqual([false, false, false, false]);
    expect(none.map((step) => step.to)).toEqual([
      "/settings",
      "/settings/email",
      "/settings/keys",
      "/posts",
    ]);
  });

  it("leaves out a step the person may not read", () => {
    const steps = setupSteps({ name: null, resendConnected: null, keyCount: null, published: 0 });
    expect(steps.map((step) => step.title)).toEqual(["Publish your first post"]);
  });
});

describe("setupPercent", () => {
  it("is the share of steps done", () => {
    const steps = setupSteps({ name: "x", resendConnected: false, keyCount: 1, published: 0 });
    expect(setupPercent(steps)).toBe(50);
    expect(setupPercent([])).toBe(0);
  });
});
