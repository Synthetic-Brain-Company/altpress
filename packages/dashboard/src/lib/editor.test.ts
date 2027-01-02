import { describe, expect, it } from "vitest";
import {
  defaultScheduleValue,
  editorApi,
  NEW_PAGE_TITLE,
  NEW_POST_TITLE,
  publishView,
  readScheduleValue,
  sameDraft,
  saveLabel,
  scheduleLabel,
  toLocalInput,
} from "./editor";
import { postsApi } from "./posts";

const draft = { title: "A", subtitle: "B", content: '{"type":"doc"}' };

describe("sameDraft", () => {
  it("is true only when title, subtitle and content all match", () => {
    expect(sameDraft(draft, { ...draft })).toBe(true);
    expect(sameDraft(draft, { ...draft, title: "A2" })).toBe(false);
    expect(sameDraft(draft, { ...draft, subtitle: "" })).toBe(false);
    expect(sameDraft(draft, { ...draft, content: '{"type":"doc","content":[]}' })).toBe(false);
  });
});

describe("saveLabel", () => {
  it("has a different word for every state", () => {
    const words = (["saved", "unsaved", "saving", "failed"] as const).map(saveLabel);
    expect(new Set(words).size).toBe(4);
    expect(saveLabel("failed")).toBe("Could not save");
  });
});

describe("publishView", () => {
  it("offers Publish only for a draft", () => {
    expect(publishView("draft")).toMatchObject({ kind: "publish", confirm: "Publish now" });
    expect(publishView("published")).toEqual({ kind: "live" });
    expect(publishView("scheduled")).toEqual({ kind: "scheduled" });
  });
});

describe("editorApi", () => {
  async function capture(run: () => Promise<unknown>) {
    const seen: { url: string; method?: string; body?: string }[] = [];
    const real = globalThis.fetch;
    globalThis.fetch = (async (url: string, init?: RequestInit) => {
      seen.push({ url, method: init?.method, body: init?.body as string | undefined });
      return new Response("{}", { status: 200 });
    }) as typeof fetch;
    try {
      await run();
    } finally {
      globalThis.fetch = real;
    }
    return seen;
  }

  it("saves with PATCH, sends the text as JSON, and never sends a blank title", async () => {
    const [request] = await capture(() =>
      editorApi.save("pst_x", {
        title: "   ",
        subtitle: "S",
        content: '{"type":"doc","content":[]}',
      }),
    );
    expect(request?.url).toBe("/api/v1/posts/pst_x");
    expect(request?.method).toBe("PATCH");
    expect(JSON.parse(request?.body ?? "{}")).toEqual({
      title: NEW_POST_TITLE,
      subtitle: "S",
      content: { type: "doc", content: [] },
    });
  });

  it("starts a draft with POST", async () => {
    const [request] = await capture(() => editorApi.create());
    expect(request?.url).toBe("/api/v1/posts");
    expect(request?.method).toBe("POST");
    expect(JSON.parse(request?.body ?? "{}")).toEqual({ title: NEW_POST_TITLE });
  });

  it("starts a page with POST and kind page (D-168)", async () => {
    const [request] = await capture(() => editorApi.createPage());
    expect(request?.url).toBe("/api/v1/posts");
    expect(request?.method).toBe("POST");
    expect(JSON.parse(request?.body ?? "{}")).toEqual({ title: NEW_PAGE_TITLE, kind: "page" });
  });
});

describe("schedule box", () => {
  const NOW = new Date(2026, 11, 15, 10, 20);

  it("writes a local time the way the box wants it", () => {
    expect(toLocalInput(new Date(2026, 0, 5, 7, 3))).toBe("2026-01-05T07:03");
  });

  it("offers the next full hour", () => {
    expect(defaultScheduleValue(NOW)).toBe("2026-12-15T11:00");
    expect(defaultScheduleValue(new Date(2026, 11, 15, 23, 40))).toBe("2026-12-16T00:00");
  });

  it("accepts a future time and gives the ISO time and the words", () => {
    const choice = readScheduleValue("2026-12-16T07:00", NOW, "UTC");
    expect(choice.ok).toBe(true);
    if (choice.ok) {
      expect(choice.iso).toBe(new Date(2026, 11, 16, 7, 0).toISOString());
      expect(choice.label).toMatch(/^Wed 16 Dec, \d{1,2}:\d{2} (AM|PM)$/);
    }
  });

  it("refuses an empty box, a bad time, the past, and more than a year away", () => {
    for (const [value, message] of [
      ["", "Pick a date and a time."],
      ["not a time", "Pick a date and a time."],
      ["2026-12-15T10:20", "Pick a time in the future."],
      ["2026-12-01T10:00", "Pick a time in the future."],
      ["2028-01-01T10:00", "Pick a time within the next year."],
    ] as const) {
      expect(readScheduleValue(value, NOW)).toEqual({ ok: false, message });
    }
  });

  it("shows a scheduled time as a day and a clock time", () => {
    expect(scheduleLabel("2026-12-16T07:00:00Z", NOW, "UTC")).toBe("Wed 16 Dec, 7:00 AM");
  });
});

describe("postsApi schedule calls", () => {
  it("sends the time to the publish route, and cancels with unschedule", async () => {
    const seen: { url: string; body?: string }[] = [];
    const real = globalThis.fetch;
    globalThis.fetch = (async (url: string, init?: RequestInit) => {
      seen.push({ url, body: init?.body as string | undefined });
      return new Response("{}", { status: 200 });
    }) as typeof fetch;
    try {
      await postsApi.schedule("pst_x", "2026-12-16T07:00:00.000Z");
      await postsApi.unschedule("pst_x");
    } finally {
      globalThis.fetch = real;
    }
    expect(seen[0]?.url).toBe("/api/v1/posts/pst_x/publish");
    expect(JSON.parse(seen[0]?.body ?? "{}")).toEqual({ scheduledAt: "2026-12-16T07:00:00.000Z" });
    expect(seen[1]?.url).toBe("/api/v1/posts/pst_x/unschedule");
  });
});
