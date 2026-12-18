import { describe, expect, it } from "vitest";
import {
  ago,
  approvalsApi,
  approveLabel,
  askedBy,
  kindLabel,
  queueSummary,
  shortcutFor,
} from "./approvals";

const press = (key: string, extra: Record<string, unknown> = {}) =>
  shortcutFor({
    key,
    ctrlKey: false,
    altKey: false,
    metaKey: false,
    target: { tagName: "BODY" },
    ...extra,
  });

describe("words", () => {
  it("names the request and the button by what will happen", () => {
    expect(kindLabel("posts.publish")).toBe("Publish a post");
    expect(approveLabel("posts.publish")).toBe("Approve and publish");
    expect(approveLabel("issues.send")).toBe("Approve and send");
    expect(kindLabel("something.new")).toBe("something.new");
    expect(approveLabel("something.new")).toBe("Approve");
  });

  it("says who asked", () => {
    const by = (type: "user" | "agent_key", name: string | null) =>
      askedBy({ requestedBy: { type, id: "x", name } });
    expect(by("agent_key", "Claude desktop")).toBe("Agent key: Claude desktop");
    expect(by("agent_key", null)).toBe("An agent key that is gone");
    expect(by("user", null)).toBe("Someone who left");
  });

  it("says how long ago", () => {
    const now = new Date("2026-12-17T10:00:00Z");
    expect(ago("2026-12-17T09:59:50Z", now)).toBe("just now");
    expect(ago("2026-12-17T09:52:00Z", now)).toBe("8 min ago");
    expect(ago("2026-12-17T07:00:00Z", now)).toBe("3 h ago");
    expect(ago("2026-12-16T09:00:00Z", now)).toBe("1 day ago");
    expect(ago("2026-12-14T09:00:00Z", now)).toBe("3 days ago");
  });

  it("sums up the queue", () => {
    expect(queueSummary(0)).toBe("Nothing is waiting for you.");
    expect(queueSummary(1)).toContain("1 thing made by agents that needs your OK");
    expect(queueSummary(3)).toContain("3 things made by agents that need your OK");
  });
});

describe("shortcutFor", () => {
  it("maps J, K, A, R and E, in either case", () => {
    expect(["j", "k", "a", "r", "e", "J", "A"].map((key) => press(key))).toEqual([
      "next",
      "previous",
      "approve",
      "reject",
      "edit",
      "next",
      "approve",
    ]);
    expect(press("x")).toBeNull();
    expect(press("Enter")).toBeNull();
  });

  it("does nothing while typing or with a modifier held", () => {
    for (const tagName of ["INPUT", "TEXTAREA", "SELECT"]) {
      expect(press("a", { target: { tagName } })).toBeNull();
    }
    expect(press("a", { target: { tagName: "DIV", isContentEditable: true } })).toBeNull();
    expect(press("a", { ctrlKey: true })).toBeNull();
    expect(press("r", { metaKey: true })).toBeNull();
    expect(press("a", { altKey: true })).toBeNull();
  });
});

describe("approvalsApi", () => {
  it("sends decisions as POST with a JSON body", async () => {
    const seen: { url: string; method?: string; body?: unknown; type?: string }[] = [];
    const real = globalThis.fetch;
    globalThis.fetch = (async (url: string, init: RequestInit) => {
      seen.push({
        url,
        method: init.method,
        body: init.body,
        type: (init.headers as Record<string, string>)?.["content-type"],
      });
      return new Response("{}", { status: 200 });
    }) as typeof fetch;
    try {
      await approvalsApi.approve("apr_1");
      await approvalsApi.reject("apr_2");
    } finally {
      globalThis.fetch = real;
    }
    expect(seen).toEqual([
      {
        url: "/api/v1/approvals/apr_1/approve",
        method: "POST",
        body: "{}",
        type: "application/json",
      },
      {
        url: "/api/v1/approvals/apr_2/reject",
        method: "POST",
        body: "{}",
        type: "application/json",
      },
    ]);
  });
});
