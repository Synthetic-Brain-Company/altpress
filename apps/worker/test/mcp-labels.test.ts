import { env } from "cloudflare:test";
import {
  type Actor,
  createAgentKey,
  createCategory,
  createDraft,
  createTag,
  publishPost,
  updatePost,
} from "@altpress/core";
import { activityEntries, createDb } from "@altpress/db";
import { TOOL_NAMES } from "@altpress/mcp";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { resetDatabase } from "./migrate";

const BASE_URL = "http://localhost:8787";
const testEnv = { ...env, SITE_URL: BASE_URL };
const db = () => createDb(env.DB);
const owner: Actor = { type: "user", id: "usr_00000000000000000000000a", role: "owner" };
const ctx = { waitUntil() {}, passThroughOnException() {} } as unknown as ExecutionContext;

beforeEach(resetDatabase);

async function makeKey(scopes: string[]) {
  // biome-ignore lint/suspicious/noExplicitAny: test passes scope names as plain strings.
  return createAgentKey(db(), owner, { name: "Test key", scopes: scopes as any });
}

/** Sends one JSON-RPC message to /mcp. The server answers as an event stream or as plain JSON. */
async function rpc(secret: string, method: string, params?: unknown) {
  const res = await createApp().request(
    `${BASE_URL}/mcp`,
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        host: "localhost:8787",
        authorization: `Bearer ${secret}`,
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    },
    testEnv,
    ctx,
  );
  const text = await res.text();
  const data =
    text.startsWith("event:") || text.includes("\ndata:") ? text.match(/data: (.*)/)?.[1] : text;
  return JSON.parse(data || "{}") as Record<string, unknown>;
}

async function tool(secret: string, name: string, args: Record<string, unknown> = {}) {
  const json = await rpc(secret, "tools/call", { name, arguments: args });
  const result = (json.result ?? {}) as {
    isError?: boolean;
    content?: { text: string }[];
    structuredContent?: Record<string, unknown>;
  };
  if (json.error) return { isError: true, text: JSON.stringify(json.error), data: {} };
  return {
    isError: result.isError === true,
    text: result.content?.[0]?.text ?? "",
    data: result.structuredContent ?? ({} as Record<string, unknown>),
  };
}

const ALL = ["posts:read", "drafts:write"];
type Label = { id: string; name: string; slug: string };
type PostOut = { id: string; tags: Label[]; category: Label | null };

/** A draft made by the key itself, which is the only kind the key may change. */
async function keyDraft(secret: string) {
  const made = await tool(secret, "create_draft", { title: "Agent draft", text: "Words." });
  expect(made.isError).toBe(false);
  return (made.data.post as PostOut).id;
}

describe("the tools", () => {
  it("are listed, and there is no tool to make, rename or delete a label", async () => {
    const { secret } = await makeKey(ALL);
    const reply = await rpc(secret, "tools/list");
    const names = ((reply.result as { tools: { name: string }[] }).tools ?? [])
      .map((t) => t.name)
      .sort();
    expect(names).toEqual(
      [
        "create_draft",
        "get_post",
        "list_approvals",
        "list_categories",
        "list_media",
        "list_subscribers_count",
        "list_tags",
        "request_publish",
        "request_send",
        "search_posts",
        "update_draft",
      ].sort(),
    );
    expect([...TOOL_NAMES].sort()).toEqual(names);
    for (const name of names)
      expect(name).not.toMatch(/(rename|delete|remove|merge|create_(tag|categor))/);
  });

  it("tell an agent up front that update_draft takes at most 5 tags", async () => {
    const { secret } = await makeKey(ALL);
    const reply = await rpc(secret, "tools/list");
    const tools = (reply.result as { tools: { name: string; inputSchema: unknown }[] }).tools;
    const schema = tools.find((t) => t.name === "update_draft")?.inputSchema as {
      properties: { tags: { maxItems: number } };
    };
    expect(schema.properties.tags.maxItems).toBe(5);
  });

  it("answer an unknown tool name with an error, so a rename cannot be tried", async () => {
    const { secret } = await makeKey(ALL);
    for (const name of ["rename_tag", "delete_tag", "rename_category", "delete_category"]) {
      expect((await tool(secret, name, { id: "tag_x", name: "New" })).isError, name).toBe(true);
    }
  });
});

describe("list_tags and list_categories", () => {
  it("need the posts:read scope", async () => {
    await createTag(db(), owner, "Money");
    await createCategory(db(), owner, "Essays");
    const { secret } = await makeKey(["drafts:write", "approvals:read"]);
    for (const name of ["list_tags", "list_categories"]) {
      const out = await tool(secret, name);
      expect(out.isError, name).toBe(true);
      expect(out.text, name).toContain("[not_allowed]");
    }
  });

  it("list every label by name with its id, address and live post count", async () => {
    const { secret } = await makeKey(["posts:read"]);
    const live = (await createDraft(db(), owner, { title: "Live" })).post;
    const draft = (await createDraft(db(), owner, { title: "Draft" })).post;
    const money = (await createTag(db(), owner, "Money")).tag;
    await createTag(db(), owner, "Cities");
    const essays = (await createCategory(db(), owner, "Essays")).category;
    await createCategory(db(), owner, "Notes");
    for (const post of [live, draft]) {
      await updatePost(db(), owner, post.id, { tags: ["Money"], categoryId: essays.id });
    }
    await publishPost(db(), owner, live.id);

    const tags = (await tool(secret, "list_tags")).data.tags as (Label & { postCount: number })[];
    expect(tags.map((t) => t.name)).toEqual(["Cities", "Money"]);
    expect(tags.find((t) => t.name === "Money")).toEqual({
      id: money.id,
      name: "Money",
      slug: "money",
      postCount: 1,
    });
    expect(tags.find((t) => t.name === "Cities")?.postCount).toBe(0);

    const cats = (await tool(secret, "list_categories")).data.categories as (Label & {
      postCount: number;
    })[];
    expect(cats.map((c) => c.name)).toEqual(["Essays", "Notes"]);
    expect(cats.find((c) => c.name === "Essays")).toEqual({
      id: essays.id,
      name: "Essays",
      slug: "essays",
      postCount: 1,
    });
    expect(cats.find((c) => c.name === "Notes")?.postCount).toBe(0);
  });

  it("answer with an empty list when there are none", async () => {
    const { secret } = await makeKey(["posts:read"]);
    expect((await tool(secret, "list_tags")).data).toEqual({ tags: [] });
    expect((await tool(secret, "list_categories")).data).toEqual({ categories: [] });
  });
});

describe("update_draft with tags and a category", () => {
  it("gives the draft exactly these tags, and new names make new tags", async () => {
    const { secret } = await makeKey(ALL);
    const id = await keyDraft(secret);
    await createTag(db(), owner, "Money");
    const out = await tool(secret, "update_draft", { id, tags: ["Money", "Fresh idea"] });
    expect(out.isError).toBe(false);
    const post = out.data.post as PostOut;
    expect(post.tags.map((t) => t.name).sort()).toEqual(["Fresh idea", "Money"]);
    expect(post.tags.every((t) => t.id.startsWith("tag_") && t.slug)).toBe(true);
    const tagsNow = (await tool(secret, "list_tags")).data.tags as Label[];
    expect(tagsNow.map((t) => t.name)).toContain("Fresh idea");
    const logged = await db().select().from(activityEntries);
    expect(logged.filter((e) => e.action === "tag.created")).toHaveLength(2);
  });

  it("replaces the old tags, and an empty list removes them all", async () => {
    const { secret } = await makeKey(ALL);
    const id = await keyDraft(secret);
    await tool(secret, "update_draft", { id, tags: ["One", "Two"] });
    const swapped = await tool(secret, "update_draft", { id, tags: ["Two", "Three"] });
    expect((swapped.data.post as PostOut).tags.map((t) => t.name).sort()).toEqual(["Three", "Two"]);
    const cleared = await tool(secret, "update_draft", { id, tags: [] });
    expect((cleared.data.post as PostOut).tags).toEqual([]);
  });

  it("refuses more than 5 tags and leaves the tags as they were", async () => {
    const { secret } = await makeKey(ALL);
    const id = await keyDraft(secret);
    await tool(secret, "update_draft", { id, tags: ["Keep"] });
    const out = await tool(secret, "update_draft", { id, tags: ["a", "b", "c", "d", "e", "f"] });
    expect(out.isError).toBe(true);
    const post = (await tool(secret, "get_post", { id })).data as unknown as PostOut;
    expect(post.tags.map((t) => t.name)).toEqual(["Keep"]);
  });

  it("puts the draft in an existing category, and null takes it out", async () => {
    const { secret } = await makeKey(ALL);
    const id = await keyDraft(secret);
    const essays = (await createCategory(db(), owner, "Essays")).category;
    const put = await tool(secret, "update_draft", { id, categoryId: essays.id });
    expect((put.data.post as PostOut).category).toEqual({
      id: essays.id,
      name: "Essays",
      slug: "essays",
    });
    const out = await tool(secret, "update_draft", { id, categoryId: null });
    expect((out.data.post as PostOut).category).toBeNull();
  });

  it("cannot make a category: an id that does not exist is refused", async () => {
    const { secret } = await makeKey(ALL);
    const id = await keyDraft(secret);
    const out = await tool(secret, "update_draft", {
      id,
      categoryId: "cat_doesnotexist0000000000",
    });
    expect(out.isError).toBe(true);
    expect(out.text).toContain("categoryId");
    expect((await tool(secret, "list_categories", {})).data.categories).toEqual([]);
  });

  it("leaves the tags and category alone when they are not sent", async () => {
    const { secret } = await makeKey(ALL);
    const id = await keyDraft(secret);
    const essays = (await createCategory(db(), owner, "Essays")).category;
    await tool(secret, "update_draft", { id, tags: ["Money"], categoryId: essays.id });
    const out = await tool(secret, "update_draft", { id, title: "New title" });
    const post = out.data.post as PostOut;
    expect(post.tags.map((t) => t.name)).toEqual(["Money"]);
    expect(post.category?.id).toBe(essays.id);
  });

  it("is refused without the drafts:write scope", async () => {
    const writer = await makeKey(ALL);
    const id = await keyDraft(writer.secret);
    const reader = await makeKey(["posts:read"]);
    const out = await tool(reader.secret, "update_draft", { id, tags: ["Nope"] });
    expect(out.isError).toBe(true);
    const post = (await tool(reader.secret, "get_post", { id })).data as unknown as PostOut;
    expect(post.tags).toEqual([]);
  });

  it("is refused for a draft a person made and for a live post", async () => {
    const { secret } = await makeKey(ALL);
    const essays = (await createCategory(db(), owner, "Essays")).category;
    const person = (await createDraft(db(), owner, { title: "By a person" })).post;
    const live = (await createDraft(db(), owner, { title: "Live" })).post;
    await publishPost(db(), owner, live.id);
    for (const id of [person.id, live.id]) {
      const out = await tool(secret, "update_draft", { id, tags: ["Nope"], categoryId: essays.id });
      expect(out.isError, id).toBe(true);
      expect(out.text, id).toContain("[not_allowed]");
    }
    const after = (await tool(secret, "get_post", { id: person.id })).data as unknown as PostOut;
    expect(after.tags).toEqual([]);
    expect(after.category).toBeNull();
  });
});

describe("posts in tool answers", () => {
  it("show their tags and category in search_posts and get_post", async () => {
    const { secret } = await makeKey(ALL);
    const id = await keyDraft(secret);
    const essays = (await createCategory(db(), owner, "Essays")).category;
    await tool(secret, "update_draft", { id, tags: ["Money"], categoryId: essays.id });
    const found = (await tool(secret, "search_posts", {})).data.posts as PostOut[];
    expect(found[0]?.tags.map((t) => t.name)).toEqual(["Money"]);
    expect(found[0]?.category?.name).toBe("Essays");
    const one = (await tool(secret, "get_post", { id })).data as unknown as PostOut;
    expect(one.tags.map((t) => t.name)).toEqual(["Money"]);
    expect(one.category?.name).toBe("Essays");
  });
});
