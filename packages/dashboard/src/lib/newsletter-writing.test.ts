import { afterEach, describe, expect, it, vi } from "vitest";
import {
  canWrite,
  cleanNote,
  LINE_KINDS,
  letterDate,
  NOTE_MAX,
  newsletterWritingApi,
  nextAttempt,
  pickedLabel,
  togglePost,
} from "./newsletter-writing";

afterEach(() => vi.unstubAllGlobals());

function fake(answer: unknown, status = 200) {
  const calls: { url: string; init: RequestInit }[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return new Response(JSON.stringify(answer), {
      status,
      headers: { "content-type": "application/json" },
    });
  });
  return calls;
}

const draft = {
  id: "ndr_one",
  postId: "pst_one",
  title: "This week",
  note: "",
  subjects: ["A", "B", "C", "D", "E"],
  previews: ["P1", "P2", "P3"],
  sourcePostIds: ["pst_a"],
  researchPackId: "",
  createdAt: "2026-12-15T10:00:00Z",
};

describe("newsletterWritingApi", () => {
  it("asks with the posts, the note and the Idempotency-Key, and gives back the draft", async () => {
    const calls = fake({ draft }, 201);
    const result = await newsletterWritingApi.ask(["pst_a", "pst_b"], "Open with fees", "key-1");
    expect(result).toEqual(draft);
    expect(calls[0]?.url).toBe("/api/v1/newsletter-drafts");
    expect(calls[0]?.init.method).toBe("POST");
    expect(JSON.parse(String(calls[0]?.init.body))).toEqual({
      postIds: ["pst_a", "pst_b"],
      note: "Open with fees",
    });
    const headers = (calls[0]?.init.headers ?? {}) as Record<string, string>;
    expect(headers["idempotency-key"]).toBe("key-1");
  });

  it("sends the research pack ID when one is picked, and leaves it out when not", async () => {
    const calls = fake({ draft }, 201);
    await newsletterWritingApi.ask(["pst_a"], "", "key-3", "rpk_one");
    await newsletterWritingApi.ask(["pst_a"], "", "key-4");
    expect(JSON.parse(String(calls[0]?.init.body))).toEqual({
      postIds: ["pst_a"],
      researchPackId: "rpk_one",
    });
    expect(JSON.parse(String(calls[1]?.init.body))).toEqual({ postIds: ["pst_a"] });
  });

  it("leaves the note out when it is empty", async () => {
    const calls = fake({ draft }, 201);
    await newsletterWritingApi.ask(["pst_a"], "", "key-2");
    expect(JSON.parse(String(calls[0]?.init.body))).toEqual({ postIds: ["pst_a"] });
  });

  it("lists letters, with a cursor made safe for an address", async () => {
    const calls = fake({ items: [draft], nextCursor: null });
    await newsletterWritingApi.list();
    await newsletterWritingApi.list("a b&c");
    expect(calls[0]?.url).toBe("/api/v1/newsletter-drafts");
    expect(calls[1]?.url).toBe("/api/v1/newsletter-drafts?cursor=a%20b%26c");
  });
});

describe("picking posts", () => {
  it("adds a post, removes a picked one, keeps the order, and never adds a sixth", () => {
    expect(togglePost([], "a")).toEqual(["a"]);
    expect(togglePost(["a", "b"], "c")).toEqual(["a", "b", "c"]);
    expect(togglePost(["a", "b", "c"], "b")).toEqual(["a", "c"]);
    const five = ["a", "b", "c", "d", "e"];
    expect(togglePost(five, "f")).toEqual(five);
    expect(togglePost(five, "e")).toEqual(["a", "b", "c", "d"]);
  });

  it("says how many are picked, and what to do when none is", () => {
    expect(pickedLabel(0)).toBe("Pick 1 to 5 posts.");
    expect(pickedLabel(1)).toBe("1 of 5 post picked");
    expect(pickedLabel(3)).toBe("3 of 5 posts picked");
  });

  it("allows a letter for 1 to 5 posts and a note of at most 500 characters", () => {
    expect(canWrite([], "")).toBe(false);
    expect(canWrite(["a"], "")).toBe(true);
    expect(canWrite(["a", "b", "c", "d", "e"], "")).toBe(true);
    expect(canWrite(["a", "b", "c", "d", "e", "f"], "")).toBe(false);
    expect(canWrite(["a"], "x".repeat(NOTE_MAX))).toBe(true);
    expect(canWrite(["a"], "x".repeat(NOTE_MAX + 1))).toBe(false);
    expect(canWrite(["a"], `  ${"x ".repeat(250)}  `)).toBe(true);
  });

  it("cleans the note like the server does", () => {
    expect(cleanNote("  open   with\n the fee  ")).toBe("open with the fee");
  });
});

describe("nextAttempt", () => {
  let n = 0;
  const make = () => `key-${++n}`;

  it("keeps the key for the same posts, order and note, and changes it for any change", () => {
    const first = nextAttempt(null, ["a", "b"], "note", make);
    expect(nextAttempt(first, ["a", "b"], "  note ", make)).toBe(first);
    expect(nextAttempt(first, ["b", "a"], "note", make).key).not.toBe(first.key);
    expect(nextAttempt(first, ["a"], "note", make).key).not.toBe(first.key);
    expect(nextAttempt(first, ["a", "b"], "other", make).key).not.toBe(first.key);
    expect(nextAttempt(first, ["a", "b"], "note", make, "rpk_one").key).not.toBe(first.key);
    const withPack = nextAttempt(null, ["a"], "", make, "rpk_one");
    expect(nextAttempt(withPack, ["a"], "", make, "rpk_one")).toBe(withPack);
    expect(nextAttempt(withPack, ["a"], "", make, "rpk_two").key).not.toBe(withPack.key);
  });
});

describe("letterDate", () => {
  it("writes a day, a short month and a year, and nothing for a bad date", () => {
    expect(letterDate("2026-12-15T10:00:00Z")).toBe("15 Dec 2026");
    expect(letterDate("not a date")).toBe("");
  });
});

describe("LINE_KINDS", () => {
  it("fills the subject line from the subject and the preview text from the preview", () => {
    expect(LINE_KINDS.subject).toEqual({ noun: "subject line", field: "emailSubject" });
    expect(LINE_KINDS.preview).toEqual({ noun: "preview text", field: "emailPreview" });
  });
});
