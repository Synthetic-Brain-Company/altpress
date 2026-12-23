import { env } from "cloudflare:test";
import { type Actor, createAgentKey, saveEmailSettings, saveResendKey } from "@altpress/core";
import { createKeyRing } from "@altpress/crypto";
import {
  activityEntries,
  approvalRequests,
  createDb,
  issues,
  posts,
  subscribers,
} from "@altpress/db";
import { MCP_SCOPES, TOOL_NAMES } from "@altpress/mcp";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { resetDatabase } from "./migrate";
import { addTopic } from "./topic";

const BASE_URL = "http://localhost:8787";
const MASTER_KEY = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
const RING = createKeyRing([{ version: 1, key: MASTER_KEY }]);
const testEnv = { ...env, SITE_URL: BASE_URL, MASTER_KEY };
const db = () => createDb(env.DB);
const OWNER_ID = "usr_00000000000000000000000a";
const owner: Actor = { type: "user", id: OWNER_ID, role: "owner" };
const ctx = { waitUntil() {}, passThroughOnException() {} } as unknown as ExecutionContext;

beforeEach(resetDatabase);

async function makeKey(scopes: string[]) {
  // biome-ignore lint/suspicious/noExplicitAny: test passes scope names as plain strings.
  return createAgentKey(db(), owner, { name: "Test key", scopes: scopes as any });
}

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

let counter = 0;
async function addPost(status: "draft" | "published" = "published") {
  counter += 1;
  const id = `pst_${String(counter).padStart(24, "0")}`;
  await db()
    .insert(posts)
    .values({
      id,
      title: `Post ${counter}`,
      slug: `post-${counter}`,
      content: JSON.stringify({ type: "doc", content: [] }),
      status,
      createdByType: "user",
      createdById: OWNER_ID,
      publishedAt: status === "published" ? new Date() : null,
    });
  return id;
}

async function connectResend() {
  await saveResendKey(db(), RING, owner, "re_madeUpKeyForTests123");
  await saveEmailSettings(db(), RING, owner, {
    fromAddress: "hello@news.example.test",
    segmentId: "seg_made_up_1",
    postalAddress: "1 Example Road\nTown, 12345",
  });
  await addTopic(db(), RING);
}

async function addReader() {
  await db().insert(subscribers).values({
    email: "reader@example.test",
    status: "confirmed",
    requestedAt: new Date(),
    confirmedAt: new Date(),
  });
}

/** A ready site and a live post. */
async function ready() {
  await connectResend();
  await addReader();
  return await addPost();
}

beforeEach(() => {
  counter = 0;
});

describe("the request_send tool", () => {
  it("is in the list, and no tool name sends, publishes or deletes", async () => {
    expect(TOOL_NAMES).toContain("request_send");
    const { secret } = await makeKey(["send:request"]);
    const reply = await rpc(secret, "tools/list");
    const names = (reply.result as { tools: { name: string }[] }).tools.map((t) => t.name);
    expect(names).toContain("request_send");
    for (const name of names) expect(name).not.toMatch(/^(send|publish|delete)_/);
  });

  it("is never offered to a connected app", () => {
    expect(MCP_SCOPES as readonly string[]).not.toContain("send:request");
  });

  it("needs a topic when the site has several, and the approval keeps the one that was named", async () => {
    const postId = await ready();
    const second = await addTopic(db(), RING, "Second");
    const { secret } = await makeKey(["send:request"]);
    const none = await tool(secret, "request_send", { postId });
    expect(none.isError).toBe(true);
    expect(none.text).toContain("Choose a topic");
    expect(await db().select().from(approvalRequests)).toHaveLength(0);
    const named = await tool(secret, "request_send", { postId, topicId: second });
    expect(named.isError).toBe(false);
    const [request] = await db().select().from(approvalRequests);
    expect(request?.topicId).toBe(second);
  });

  it("makes an approval request and queues nothing", async () => {
    const postId = await ready();
    const { secret } = await makeKey(["send:request"]);
    const out = await tool(secret, "request_send", { postId });
    expect(out.isError).toBe(false);
    expect(out.data).toMatchObject({ status: "waiting_for_owner", scheduledFor: null });
    const requests = await db().select().from(approvalRequests);
    expect(requests).toHaveLength(1);
    expect(requests[0]).toMatchObject({
      id: out.data.approvalId,
      kind: "issues.send",
      status: "waiting",
      targetType: "post",
      targetId: postId,
      requestedByType: "agent_key",
    });
    expect(await db().select().from(issues)).toHaveLength(0);
    const log = await db().select().from(activityEntries);
    expect(log.length).toBeGreaterThan(0);
  });

  it("passes on the send time", async () => {
    const postId = await ready();
    const { secret } = await makeKey(["send:request"]);
    const at = new Date(Date.now() + 3 * 24 * 3600_000).toISOString();
    const out = await tool(secret, "request_send", { postId, scheduledAt: at });
    expect(out.isError).toBe(false);
    expect(out.data.scheduledFor).toBe(at);
    expect((await tool(secret, "request_send", { postId, scheduledAt: "soon" })).isError).toBe(
      true,
    );
  });

  it("gives back the same request when asked twice", async () => {
    const postId = await ready();
    const { secret } = await makeKey(["send:request"]);
    const first = await tool(secret, "request_send", { postId });
    const second = await tool(secret, "request_send", { postId });
    expect(second.data.approvalId).toBe(first.data.approvalId);
    expect(await db().select().from(approvalRequests)).toHaveLength(1);
  });

  it("is refused for a key without send:request, and nothing is asked", async () => {
    const postId = await ready();
    const { secret } = await makeKey(["posts:read", "drafts:write", "publish:request"]);
    const out = await tool(secret, "request_send", { postId });
    expect(out.isError).toBe(true);
    expect(out.text).toContain("not_allowed");
    expect(await db().select().from(approvalRequests)).toHaveLength(0);
  });

  it("is refused for a post that is not live, a post that is missing and a post sent before", async () => {
    await connectResend();
    await addReader();
    const draft = await addPost("draft");
    const live = await addPost();
    const { secret } = await makeKey(["send:request"]);
    expect((await tool(secret, "request_send", { postId: draft })).isError).toBe(true);
    expect((await tool(secret, "request_send", { postId: "pst_nothere" })).isError).toBe(true);
    await db()
      .insert(issues)
      .values({ postId: live, requestedByType: "user", requestedById: OWNER_ID });
    const again = await tool(secret, "request_send", { postId: live });
    expect(again.isError).toBe(true);
    expect(again.text).toContain("conflict");
    expect(await db().select().from(approvalRequests)).toHaveLength(0);
  });

  it("is refused while Resend is not set up or nobody has confirmed", async () => {
    const postId = await addPost();
    const { secret } = await makeKey(["send:request"]);
    const noResend = await tool(secret, "request_send", { postId });
    expect(noResend.isError).toBe(true);
    expect(noResend.text).toContain("conflict");
    await connectResend();
    const noReaders = await tool(secret, "request_send", { postId });
    expect(noReaders.isError).toBe(true);
    expect(await db().select().from(approvalRequests)).toHaveLength(0);
  });
});
