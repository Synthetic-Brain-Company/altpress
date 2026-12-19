import { env } from "cloudflare:test";
import { type Actor, createAgentKey, createDraft, publishPost } from "@altpress/core";
import { createDb, media } from "@altpress/db";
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

const ALL = ["posts:read", "drafts:write", "media:write"];
type Cover = { id: string; url: string; width: number; height: number };
type PostOut = { id: string; cover: Cover | null };
type Picture = { id: string; url: string; filename: string; width: number; height: number };

async function addPicture(name: string, minutesAgo: number) {
  const id = `med_${name.padEnd(24, "0").slice(0, 24)}`;
  await db()
    .insert(media)
    .values({
      id,
      filename: `${name}.png`,
      contentType: "image/png",
      byteSize: 1234,
      width: 40,
      height: 30,
      createdByType: "user",
      createdById: "usr_00000000000000000000000a",
      createdAt: new Date(Date.now() - minutesAgo * 60_000),
    });
  return id;
}

describe("the tool list", () => {
  it("has list_media, a coverMediaId input and no author input or upload tool", async () => {
    expect(TOOL_NAMES).toContain("list_media");
    const { secret } = await makeKey(ALL);
    const reply = await rpc(secret, "tools/list");
    const tools = (
      reply.result as { tools: { name: string; inputSchema: { properties: object } }[] }
    ).tools;
    expect(tools.map((t) => t.name).sort()).toEqual([...TOOL_NAMES].sort());
    const update = tools.find((t) => t.name === "update_draft");
    expect(Object.keys(update?.inputSchema.properties ?? {})).toContain("coverMediaId");
    expect(Object.keys(update?.inputSchema.properties ?? {})).not.toContain("authorId");
    for (const { name } of tools) expect(name).not.toMatch(/upload|author/);
  });
});

describe("list_media", () => {
  it("needs the media:write scope", async () => {
    await addPicture("one", 1);
    const { secret } = await makeKey(["posts:read", "drafts:write", "approvals:read"]);
    const out = await tool(secret, "list_media");
    expect(out.isError).toBe(true);
    expect(out.text).toContain("[not_allowed]");
  });

  it("lists the pictures newest first, a page at a time", async () => {
    await addPicture("oldest", 30);
    await addPicture("middle", 20);
    await addPicture("newest", 10);
    const { secret } = await makeKey(["media:write"]);
    const first = await tool(secret, "list_media", { limit: 2 });
    const page = first.data as { pictures: Picture[]; nextCursor: string | null };
    expect(page.pictures.map((p) => p.filename)).toEqual(["newest.png", "middle.png"]);
    expect(page.pictures[0]).toMatchObject({
      id: `med_${"newest".padEnd(24, "0")}`,
      url: `/media/med_${"newest".padEnd(24, "0")}`,
      contentType: "image/png",
      size: 1234,
      width: 40,
      height: 30,
    });
    expect(page.nextCursor).toBeTruthy();
    const second = await tool(secret, "list_media", { limit: 2, cursor: page.nextCursor });
    const rest = second.data as { pictures: Picture[]; nextCursor: string | null };
    expect(rest.pictures.map((p) => p.filename)).toEqual(["oldest.png"]);
    expect(rest.nextCursor).toBeNull();
  });

  it("refuses a limit over 100", async () => {
    const { secret } = await makeKey(["media:write"]);
    expect((await tool(secret, "list_media", { limit: 101 })).isError).toBe(true);
  });
});

describe("update_draft with a cover", () => {
  async function newDraft(secret: string) {
    const made = await tool(secret, "create_draft", { title: "Mine" });
    return (made.data as { post: PostOut }).post.id;
  }

  it("sets, keeps and removes the cover, with drafts:write alone", async () => {
    const picture = await addPicture("cover", 5);
    const { secret } = await makeKey(["drafts:write"]);
    const id = await newDraft(secret);
    const set = await tool(secret, "update_draft", { id, coverMediaId: picture });
    expect(set.isError).toBe(false);
    expect((set.data as { post: PostOut }).post.cover).toEqual({
      id: picture,
      url: `/media/${picture}`,
      width: 40,
      height: 30,
    });
    // Not sent: the cover stays.
    const kept = await tool(secret, "update_draft", { id, title: "Renamed" });
    expect((kept.data as { post: PostOut }).post.cover?.id).toBe(picture);
    const gone = await tool(secret, "update_draft", { id, coverMediaId: null });
    expect((gone.data as { post: PostOut }).post.cover).toBeNull();
  });

  it("refuses a picture that does not exist, or is not a picture id, and changes nothing", async () => {
    const picture = await addPicture("cover", 5);
    const { secret } = await makeKey(["drafts:write", "posts:read"]);
    const id = await newDraft(secret);
    await tool(secret, "update_draft", { id, coverMediaId: picture });
    for (const bad of [`med_${"x".repeat(24)}`, "nope", "../media"]) {
      const out = await tool(secret, "update_draft", { id, coverMediaId: bad });
      expect(out.isError, bad).toBe(true);
      expect(out.text, bad).toContain("[invalid_input]");
    }
    const post = await tool(secret, "get_post", { id });
    expect((post.data as PostOut).cover?.id).toBe(picture);
  });

  it("is refused without drafts:write, for a person's draft and for a live post", async () => {
    const picture = await addPicture("cover", 5);
    const writer = await makeKey(["drafts:write"]);
    const mine = await newDraft(writer.secret);
    const readOnly = await makeKey(["posts:read", "media:write"]);
    const denied = await tool(readOnly.secret, "update_draft", { id: mine, coverMediaId: picture });
    expect(denied.isError).toBe(true);
    const person = (await createDraft(db(), owner, { title: "Person" })).post;
    const other = await tool(writer.secret, "update_draft", {
      id: person.id,
      coverMediaId: picture,
    });
    expect(other.isError).toBe(true);
    const live = await newDraft(writer.secret);
    await publishPost(db(), owner, live);
    const late = await tool(writer.secret, "update_draft", { id: live, coverMediaId: picture });
    expect(late.isError).toBe(true);
  });

  it("cannot set an author: the input is ignored and the post has none", async () => {
    const { secret } = await makeKey(["drafts:write", "posts:read"]);
    const id = await newDraft(secret);
    const out = await tool(secret, "update_draft", { id, authorId: owner.id, title: "Still mine" });
    expect(out.isError).toBe(false);
    const row = await env.DB.prepare("select author_id from posts where id = ?").bind(id).first();
    expect(row?.author_id).toBeNull();
  });

  it("shows the cover in get_post and search_posts", async () => {
    const picture = await addPicture("cover", 5);
    const { secret } = await makeKey(ALL);
    const id = await newDraft(secret);
    await tool(secret, "update_draft", { id, coverMediaId: picture });
    const got = await tool(secret, "get_post", { id });
    expect((got.data as PostOut).cover?.id).toBe(picture);
    const found = await tool(secret, "search_posts", {});
    expect((found.data as { posts: PostOut[] }).posts[0]?.cover?.id).toBe(picture);
  });
});
