import { describe, expect, it } from "vitest";
import { editorApi, NEW_POST_TITLE, publishView, sameDraft, saveLabel } from "./editor";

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
});
