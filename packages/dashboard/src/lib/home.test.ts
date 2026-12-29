import { describe, expect, it } from "vitest";
import type { Approval } from "./approvals";
import {
  greeting,
  needsYou,
  type SetupFacts,
  setupPercent,
  setupSteps,
  subline,
  tiles,
} from "./home";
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

describe("tiles", () => {
  it("shows the post counts and the requests that wait", () => {
    expect(tiles({ all: 9, draft: 4, scheduled: 1, published: 4 }, 3)).toEqual([
      { label: "Published", value: 4 },
      { label: "Drafts", value: 4 },
      { label: "Scheduled", value: 1 },
      { label: "Waiting for your OK", value: 3 },
    ]);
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
