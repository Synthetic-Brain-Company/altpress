import { describe, expect, it } from "vitest";
import { activityApi, DEFAULT_FILTERS, whenLabel, whoView, describe as words } from "./activity";

const NOW = new Date("2026-12-17T10:00:00Z");

describe("describe", () => {
  it("names a new tag", () => {
    expect(words({ action: "tag.created", targetId: "tag_x", details: {} })).toBe("Made a tag");
  });

  it("names a picture upload", () => {
    expect(words({ action: "media.uploaded", targetId: "med_x", details: {} })).toBe(
      "Added a picture",
    );
  });

  it("says what happened in plain words", () => {
    expect(words({ action: "post.draft_created", targetId: "pst_x", details: {} })).toBe(
      "Made a draft",
    );
    expect(
      [
        "post.published",
        "post.unpublished",
        "post.updated",
        "post.deleted",
        "approval.requested",
      ].map((action) => words({ action, targetId: null, details: {} })),
    ).toEqual([
      "Published a post",
      "Took a post down",
      "Edited a post",
      "Deleted a post",
      "Asked for approval",
    ]);
    expect(words({ action: "key.created", targetId: null, details: { name: "Zapier" } })).toBe(
      'Made the agent key "Zapier"',
    );
    expect(words({ action: "key.revoked", targetId: null, details: { name: "Zapier" } })).toBe(
      'Revoked the agent key "Zapier"',
    );
    expect(words({ action: "settings.updated", targetId: "site.name", details: {} })).toBe(
      "Changed the setting site.name",
    );
    expect(words({ action: "secret.saved", targetId: null, details: {} })).toBe("Saved a secret");
  });

  it("shows the action name when there are no words for it, and never a raw object", () => {
    expect(words({ action: "newsletter.sent", targetId: null, details: { a: 1 } })).toBe(
      "newsletter.sent",
    );
    expect(words({ action: "key.created", targetId: null, details: { name: { x: 1 } } })).toBe(
      'Made the agent key ""',
    );
  });
});

describe("whoView", () => {
  it("names people, keys and AltPress, with a fallback when the name is gone", () => {
    expect(whoView({ actorType: "user", actorName: "Kavya Menon" })).toEqual({
      name: "Kavya Menon",
      kind: "person",
    });
    expect(whoView({ actorType: "user", actorName: null })).toEqual({
      name: "Someone who left",
      kind: "person",
    });
    expect(whoView({ actorType: "agent_key", actorName: "Zapier" })).toEqual({
      name: "Zapier",
      kind: "agent",
    });
    expect(whoView({ actorType: "agent_key", actorName: null }).kind).toBe("agent");
    expect(whoView({ actorType: "system", actorName: null })).toEqual({
      name: "AltPress",
      kind: "system",
    });
  });
});

describe("whenLabel", () => {
  it("says Today and Yesterday, then the day, then the year when it is not this year", () => {
    expect(whenLabel("2026-12-17T04:34:00Z", NOW, "UTC")).toBe("Today 4:34 AM");
    expect(whenLabel("2026-12-16T20:12:00Z", NOW, "UTC")).toBe("Yesterday 8:12 PM");
    expect(whenLabel("2026-12-13T07:06:00Z", NOW, "UTC")).toBe("Sun 13 Dec, 7:06 AM");
    expect(whenLabel("2025-03-02T07:06:00Z", NOW, "UTC")).toBe("Sun 2 Mar 2025, 7:06 AM");
  });
});

describe("activityApi.list", () => {
  it("sends the days, and only the filters that are set", async () => {
    const urls: string[] = [];
    const real = globalThis.fetch;
    globalThis.fetch = (async (url: string) => {
      urls.push(url);
      return new Response(JSON.stringify({ data: [], nextCursor: null }), { status: 200 });
    }) as typeof fetch;
    try {
      await activityApi.list(DEFAULT_FILTERS, null);
      await activityApi.list({ who: "agent_key", kind: "post", days: 30 }, "abc");
    } finally {
      globalThis.fetch = real;
    }
    expect(urls).toEqual([
      "/api/v1/activity?limit=50&days=7",
      "/api/v1/activity?limit=50&days=30&who=agent_key&kind=post&cursor=abc",
    ]);
  });
});
