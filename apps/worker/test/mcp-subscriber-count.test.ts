import { env } from "cloudflare:test";
import { type Actor, createAgentKey, importSubscribers } from "@altpress/core";
import { createDb, subscribers } from "@altpress/db";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { resetDatabase } from "./migrate";

const BASE_URL = "http://localhost:8787";
const testEnv = { ...env, SITE_URL: BASE_URL };
const db = () => createDb(env.DB);
const owner: Actor = { type: "user", id: "usr_00000000000000000000000a", role: "owner" };
const ctx = { waitUntil() {}, passThroughOnException() {} } as unknown as ExecutionContext;

beforeEach(resetDatabase);

async function makeKey(scopes: string[], extra: { expiresAt?: Date } = {}) {
  const made = await createAgentKey(
    db(),
    owner,
    // biome-ignore lint/suspicious/noExplicitAny: test passes scope names as plain strings.
    { name: "Test key", scopes: scopes as any, ...extra },
  );
  return made;
}

interface Reply {
  status: number;
  json: Record<string, unknown>;
  headers: Headers;
}

/** Sends one JSON-RPC message to /mcp. The server answers as an event stream or as plain JSON. */
async function rpc(secret: string | null, method: string, params?: unknown): Promise<Reply> {
  const headers: Record<string, string> = {
    "content-type": "application/json",
    accept: "application/json, text/event-stream",
    host: "localhost:8787",
  };
  if (secret) headers.authorization = `Bearer ${secret}`;
  const res = await createApp().request(
    `${BASE_URL}/mcp`,
    { method: "POST", headers, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) },
    testEnv,
    ctx,
  );
  const text = await res.text();
  const data =
    text.startsWith("event:") || text.includes("\ndata:") ? text.match(/data: (.*)/)?.[1] : text;
  return { status: res.status, json: JSON.parse(data || "{}"), headers: res.headers };
}

interface ToolReply {
  isError: boolean;
  text: string;
  data: Record<string, unknown>;
}

async function tool(
  secret: string,
  name: string,
  args: Record<string, unknown> = {},
): Promise<ToolReply> {
  const reply = await rpc(secret, "tools/call", { name, arguments: args });
  const result = (reply.json.result ?? {}) as {
    isError?: boolean;
    content?: { text: string }[];
    structuredContent?: Record<string, unknown>;
  };
  if (reply.json.error) {
    return { isError: true, text: JSON.stringify(reply.json.error), data: {} };
  }
  return {
    isError: result.isError === true,
    text: result.content?.[0]?.text ?? "",
    data: result.structuredContent ?? {},
  };
}

const rows = (
  status: "pending" | "confirmed" | "unsubscribed" | "bounced" | "complained",
  n: number,
  tag: string,
) =>
  Array.from({ length: n }, (_, i) => ({
    email: `${tag}${i}@example.com`,
    status,
    requestedAt: new Date(),
  }));

describe("list_subscribers_count", () => {
  it("gives the numbers for each status and the total, and nothing else", async () => {
    await db()
      .insert(subscribers)
      .values([
        ...rows("pending", 2, "p"),
        ...rows("confirmed", 3, "c"),
        ...rows("unsubscribed", 1, "u"),
        ...rows("bounced", 1, "b"),
        ...rows("complained", 1, "x"),
      ]);
    const { secret } = await makeKey(["subscribers:count"]);
    const out = await tool(secret, "list_subscribers_count");
    expect(out.isError).toBe(false);
    expect(out.data).toEqual({
      total: 8,
      byStatus: { pending: 2, confirmed: 3, unsubscribed: 1, bounced: 1, complained: 1 },
    });
    expect(out.text).toBe("8 people in all.");
    // No address, name or ID is anywhere in the answer.
    expect(JSON.stringify(out)).not.toContain("@");
    expect(JSON.stringify(out)).not.toMatch(/sub_/);
  });

  it("says zeros for an empty list, and uses the singular for one person", async () => {
    const { secret } = await makeKey(["subscribers:count"]);
    expect((await tool(secret, "list_subscribers_count")).data).toEqual({
      total: 0,
      byStatus: { pending: 0, confirmed: 0, unsubscribed: 0, bounced: 0, complained: 0 },
    });
    await importSubscribers(db(), owner, { source: "csv", people: [{ email: "a@example.com" }] });
    expect((await tool(secret, "list_subscribers_count")).text).toBe("1 person in all.");
  });

  it("is refused for a key without the scope, also one with other scopes", async () => {
    await db()
      .insert(subscribers)
      .values(rows("confirmed", 1, "c"));
    for (const scopes of [
      ["posts:read"],
      ["subscribers:read"],
      ["stats:read"],
      [
        "posts:read",
        "drafts:write",
        "publish:request",
        "send:request",
        "approvals:read",
        "media:write",
      ],
    ]) {
      const { secret } = await makeKey(scopes);
      const out = await tool(secret, "list_subscribers_count");
      expect(out.isError, scopes.join(",")).toBe(true);
      expect(out.text).toContain("[not_allowed]");
      expect(out.data).toEqual({});
    }
  });

  it("is refused with no key", async () => {
    expect(
      (await rpc(null, "tools/call", { name: "list_subscribers_count", arguments: {} })).status,
    ).toBe(401);
  });

  it("is in the tool list, and does not change anything", async () => {
    const { secret } = await makeKey(["subscribers:count"]);
    const list = (await rpc(secret, "tools/list")).json.result as {
      tools: { name: string; annotations?: { readOnlyHint?: boolean } }[];
    };
    const found = list.tools.find((t) => t.name === "list_subscribers_count");
    expect(found?.annotations?.readOnlyHint).toBe(true);
    await tool(secret, "list_subscribers_count");
    expect(await db().select().from(subscribers)).toHaveLength(0);
  });
});
