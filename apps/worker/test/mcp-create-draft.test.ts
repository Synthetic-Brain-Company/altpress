import { env } from "cloudflare:test";
import { type Actor, createAgentKey, createCategory } from "@altpress/core";
import { activityEntries, createDb } from "@altpress/db";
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

async function postsNow(secret: string) {
  return (await tool(secret, "search_posts")).data.posts as PostOut[];
}

describe("create_draft with tags and a category", () => {
  it("tells an agent up front that it takes at most 5 tags", async () => {
    const { secret } = await makeKey(ALL);
    const reply = await rpc(secret, "tools/list");
    const tools = (reply.result as { tools: { name: string; inputSchema: unknown }[] }).tools;
    const schema = tools.find((t) => t.name === "create_draft")?.inputSchema as {
      properties: { tags: { maxItems: number }; categoryId: { anyOf: { maxLength?: number }[] } };
    };
    expect(schema.properties.tags.maxItems).toBe(5);
    expect(schema.properties.categoryId.anyOf.some((part) => part.maxLength === 64)).toBe(true);
  });

  it("makes the draft with these tags and this category, and new tag names make tags", async () => {
    const { category: essays } = await createCategory(db(), owner, "Essays");
    const { secret } = await makeKey(ALL);
    const out = await tool(secret, "create_draft", {
      title: "Filed",
      tags: ["Money", "Fresh idea"],
      categoryId: essays.id,
    });
    expect(out.isError).toBe(false);
    const post = out.data.post as PostOut;
    expect(post.tags.map((t) => t.name)).toEqual(["Money", "Fresh idea"]);
    expect(post.category).toEqual({ id: essays.id, name: "Essays", slug: "essays" });
    const again = (await postsNow(secret))[0];
    expect(again?.tags.map((t) => t.name)).toEqual(["Money", "Fresh idea"]);
    expect(again?.category?.id).toBe(essays.id);
    const logged = await db().select().from(activityEntries);
    expect(logged.filter((e) => e.action === "tag.created")).toHaveLength(2);
  });

  it("makes a plain draft when they are left out, or the category is null", async () => {
    const { secret } = await makeKey(ALL);
    const plain = await tool(secret, "create_draft", { title: "Plain" });
    expect((plain.data.post as PostOut).tags).toEqual([]);
    expect((plain.data.post as PostOut).category).toBeNull();
    const none = await tool(secret, "create_draft", { title: "None", categoryId: null });
    expect((none.data.post as PostOut).category).toBeNull();
  });

  it("refuses more than 5 tags and makes no draft", async () => {
    const { secret } = await makeKey(ALL);
    const out = await tool(secret, "create_draft", {
      title: "Too many",
      tags: ["a", "b", "c", "d", "e", "f"],
    });
    expect(out.isError).toBe(true);
    expect(await postsNow(secret)).toEqual([]);
  });

  it("cannot make a category: an id that does not exist is refused and no draft is made", async () => {
    const { secret } = await makeKey(ALL);
    for (const categoryId of [`cat_${"x".repeat(24)}`, "Essays"]) {
      const out = await tool(secret, "create_draft", { title: "Nope", categoryId });
      expect(out.isError, categoryId).toBe(true);
      expect(out.text, categoryId).toContain("[invalid_input]");
    }
    expect(await postsNow(secret)).toEqual([]);
  });

  it("gives back the first draft for the same idempotencyKey, with its tags", async () => {
    const { secret } = await makeKey(ALL);
    const args = { title: "Once", tags: ["Money"], idempotencyKey: "k1" };
    const first = await tool(secret, "create_draft", args);
    const second = await tool(secret, "create_draft", args);
    expect(first.data.created).toBe(true);
    expect(second.data.created).toBe(false);
    expect((second.data.post as PostOut).id).toBe((first.data.post as PostOut).id);
    expect((second.data.post as PostOut).tags.map((t) => t.name)).toEqual(["Money"]);
    expect(await postsNow(secret)).toHaveLength(1);
  });

  it("is refused without the drafts:write scope", async () => {
    const { secret } = await makeKey(["posts:read"]);
    const out = await tool(secret, "create_draft", { title: "No", tags: ["Money"] });
    expect(out.isError).toBe(true);
    expect(out.text).toContain("[not_allowed]");
  });
});
