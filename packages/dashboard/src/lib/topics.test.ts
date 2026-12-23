import { afterEach, describe, expect, it, vi } from "vitest";
import { issuesApi } from "./issues";
import { chosenTopicId, defaultNote, type Topic, topicState, topicsApi } from "./topics";

afterEach(() => vi.unstubAllGlobals());

const topic = (id: string, name = id): Topic => ({
  id,
  name,
  description: "",
  defaultSubscription: "opt_in",
  createdAt: "2026-12-23T00:00:00.000Z",
});

describe("topicState", () => {
  it("has nothing to choose with no topic", () => {
    expect(topicState([], "")).toEqual({ kind: "none" });
    expect(chosenTopicId(topicState([], ""))).toBeNull();
  });

  it("uses the one topic without asking", () => {
    const state = topicState([topic("top_a")], "");
    expect(state.kind).toBe("one");
    expect(chosenTopicId(state)).toBe("top_a");
  });

  it("makes the person choose among several, and chooses nothing for them", () => {
    const state = topicState([topic("top_a"), topic("top_b")], "");
    expect(state).toMatchObject({ kind: "choose", picked: "" });
    expect(chosenTopicId(state)).toBeNull();
  });

  it("keeps a pick that is in the list and drops one that is not", () => {
    const list = [topic("top_a"), topic("top_b")];
    expect(chosenTopicId(topicState(list, "top_b"))).toBe("top_b");
    expect(chosenTopicId(topicState(list, "top_gone"))).toBeNull();
  });
});

describe("defaultNote", () => {
  it("says who gets the topic", () => {
    expect(defaultNote({ defaultSubscription: "opt_in" })).toBe(
      "Every reader gets it, until they turn it off.",
    );
    expect(defaultNote({ defaultSubscription: "opt_out" })).toBe("Only readers who ask for it.");
  });
});

describe("the topics API", () => {
  it("reads the list from the topics address", async () => {
    const calls: string[] = [];
    vi.stubGlobal("fetch", async (url: string) => {
      calls.push(url);
      return new Response(JSON.stringify({ data: [topic("top_a")] }), { status: 200 });
    });
    expect(await topicsApi.list()).toEqual([topic("top_a")]);
    expect(calls).toEqual(["/api/v1/topics"]);
  });

  it("posts a new topic as it was typed", async () => {
    let seen: { url: string; init: RequestInit } | undefined;
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      seen = { url, init };
      return new Response(JSON.stringify(topic("top_a")), { status: 201 });
    });
    const input = { name: "Weekly", description: "", defaultSubscription: "opt_out" } as const;
    await topicsApi.create(input);
    expect(seen?.url).toBe("/api/v1/topics");
    expect(seen?.init.method).toBe("POST");
    expect(JSON.parse(String(seen?.init.body))).toEqual(input);
  });
});

describe("issuesApi.send with a topic", () => {
  async function bodyOf(...args: Parameters<typeof issuesApi.send>) {
    let body = "";
    vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
      body = String(init.body);
      return new Response("{}", { status: 201 });
    });
    await issuesApi.send(...args);
    return JSON.parse(body) as Record<string, unknown>;
  }

  it("sends the topic, and the time when there is one", async () => {
    expect(await bodyOf("pst_1", undefined, "top_a")).toEqual({
      postId: "pst_1",
      topicId: "top_a",
    });
    expect(await bodyOf("pst_1", "2026-12-24T09:00:00.000Z", "top_a")).toEqual({
      postId: "pst_1",
      scheduledAt: "2026-12-24T09:00:00.000Z",
      topicId: "top_a",
    });
  });

  it("sends only the post when there is no time and no topic", async () => {
    expect(await bodyOf("pst_1")).toEqual({ postId: "pst_1" });
  });
});
