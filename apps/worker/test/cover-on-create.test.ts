import { env } from "cloudflare:test";
import { type Actor, createAgentKey, createCategory } from "@altpress/core";
import { createDb, media } from "@altpress/db";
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
type Cover = { id: string; url: string; width: number; height: number };
type Label = { id: string; name: string; slug: string };
type PostOut = { id: string; cover: Cover | null; tags: Label[]; category: Label | null };

async function addPicture(name: string) {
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
    });
  return id;
}

async function post(secret: string | null, body: unknown, extra: Record<string, string> = {}) {
  const headers: Record<string, string> = { "content-type": "application/json", ...extra };
  if (secret) headers.authorization = `Bearer ${secret}`;
  return createApp().request(
    `${BASE_URL}/api/v1/posts`,
    { method: "POST", headers, body: JSON.stringify(body) },
    testEnv,
  );
}

async function listed(secret: string) {
  const res = await createApp().request(
    `${BASE_URL}/api/v1/posts`,
    { headers: { authorization: `Bearer ${secret}` } },
    testEnv,
  );
  return ((await res.json()) as { data: PostOut[] }).data;
}

describe("POST /posts with a cover", () => {
  it("makes the draft with the cover, and the post shows it", async () => {
    const picture = await addPicture("cover");
    const { secret } = await makeKey(ALL);
    const res = await post(secret, { title: "With cover", coverMediaId: picture });
    expect(res.status).toBe(201);
    const made = (await res.json()) as PostOut;
    expect(made.cover).toEqual({ id: picture, url: `/media/${picture}`, width: 40, height: 30 });
    const one = await createApp().request(
      `${BASE_URL}/api/v1/posts/${made.id}`,
      { headers: { authorization: `Bearer ${secret}` } },
      testEnv,
    );
    expect(((await one.json()) as PostOut).cover?.id).toBe(picture);
  });

  it("has no cover when it is left out or null", async () => {
    const { secret } = await makeKey(ALL);
    for (const body of [{ title: "A" }, { title: "B", coverMediaId: null }]) {
      const res = await post(secret, body);
      expect(res.status).toBe(201);
      expect(((await res.json()) as PostOut).cover).toBeNull();
    }
  });

  it("works together with tags and a category", async () => {
    const picture = await addPicture("cover");
    const { category } = await createCategory(db(), owner, "Essays");
    const { secret } = await makeKey(ALL);
    const res = await post(secret, {
      title: "All three",
      tags: ["Money"],
      categoryId: category.id,
      coverMediaId: picture,
    });
    expect(res.status).toBe(201);
    const made = (await res.json()) as PostOut;
    expect(made.cover?.id).toBe(picture);
    expect(made.category?.id).toBe(category.id);
    expect(made.tags.map((t) => t.name)).toEqual(["Money"]);
  });

  it("refuses a picture that does not exist, or is not a picture ID, and makes no draft", async () => {
    const { secret } = await makeKey(ALL);
    for (const coverMediaId of [`med_${"x".repeat(24)}`, "nope", 5, ""]) {
      const res = await post(secret, { title: "Nope", coverMediaId });
      expect(res.status, String(coverMediaId)).toBe(400);
      const body = (await res.json()) as { error: { code: string; field: string } };
      expect(body.error).toMatchObject({ code: "invalid_input", field: "coverMediaId" });
    }
    expect(await listed(secret)).toEqual([]);
  });

  it("gives back the first draft for the same Idempotency-Key, with its cover", async () => {
    const picture = await addPicture("cover");
    const { secret } = await makeKey(ALL);
    const body = { title: "Once", coverMediaId: picture };
    const first = await post(secret, body, { "idempotency-key": "k1" });
    const second = await post(secret, body, { "idempotency-key": "k1" });
    expect(first.status).toBe(201);
    expect(second.status).toBe(200);
    expect(((await second.json()) as PostOut).cover?.id).toBe(picture);
    expect(await listed(secret)).toHaveLength(1);
  });

  it("is refused for a key without drafts:write and for no sign-in", async () => {
    const picture = await addPicture("cover");
    const readOnly = await makeKey(["posts:read"]);
    expect((await post(readOnly.secret, { title: "No", coverMediaId: picture })).status).toBe(403);
    expect((await post(null, { title: "No", coverMediaId: picture })).status).toBe(401);
  });
});

describe("create_draft with a cover", () => {
  it("tells an agent about coverMediaId up front", async () => {
    const { secret } = await makeKey(ALL);
    const reply = await rpc(secret, "tools/list");
    const tools = (
      reply.result as { tools: { name: string; inputSchema: { properties: object } }[] }
    ).tools;
    const create = tools.find((t) => t.name === "create_draft");
    expect(Object.keys(create?.inputSchema.properties ?? {})).toContain("coverMediaId");
    expect(Object.keys(create?.inputSchema.properties ?? {})).not.toContain("authorId");
  });

  it("makes the draft with the cover, and null or nothing gives none", async () => {
    const picture = await addPicture("cover");
    const { secret } = await makeKey(ALL);
    const out = await tool(secret, "create_draft", { title: "Covered", coverMediaId: picture });
    expect(out.isError).toBe(false);
    expect((out.data.post as PostOut).cover).toEqual({
      id: picture,
      url: `/media/${picture}`,
      width: 40,
      height: 30,
    });
    for (const args of [{ title: "Plain" }, { title: "Null", coverMediaId: null }]) {
      expect(((await tool(secret, "create_draft", args)).data.post as PostOut).cover).toBeNull();
    }
  });

  it("refuses a picture that does not exist and makes no draft", async () => {
    const { secret } = await makeKey(ALL);
    for (const coverMediaId of [`med_${"x".repeat(24)}`, "nope"]) {
      const out = await tool(secret, "create_draft", { title: "Nope", coverMediaId });
      expect(out.isError, coverMediaId).toBe(true);
      expect(out.text, coverMediaId).toContain("[invalid_input]");
    }
    expect(await listed(secret)).toEqual([]);
  });

  it("is refused without the drafts:write scope", async () => {
    const picture = await addPicture("cover");
    const { secret } = await makeKey(["posts:read"]);
    const out = await tool(secret, "create_draft", { title: "No", coverMediaId: picture });
    expect(out.isError).toBe(true);
    expect(out.text).toContain("[not_allowed]");
  });
});
