import { env } from "cloudflare:test";
import { type Actor, createAgentKey, createDraft, revokeAgentKey } from "@altpress/core";
import { approvalRequests, createDb, posts } from "@altpress/db";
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

const ALL = ["posts:read", "drafts:write", "publish:request", "approvals:read"];

describe("signing in to /mcp", () => {
  it("answers 401 with no key", async () => {
    const reply = await rpc(null, "tools/list");
    expect(reply.status).toBe(401);
    expect(reply.json).toMatchObject({ error: { code: "not_signed_in", field: null } });
    expect(reply.headers.get("www-authenticate")).toContain("Bearer");
  });

  it("gives the same answer for a wrong, revoked or ended key", async () => {
    const good = await makeKey(ALL);
    const revoked = await makeKey(ALL);
    await revokeAgentKey(db(), owner, revoked.key.id);
    const ended = await makeKey(ALL, { expiresAt: new Date(Date.now() + 60_000) });
    await env.DB.prepare("update agent_keys set expires_at = 1000 where id = ?")
      .bind(ended.key.id)
      .run();
    const wrong = await rpc("ap_notarealkeyatall", "tools/list");
    const gone = await rpc(revoked.secret, "tools/list");
    const old = await rpc(ended.secret, "tools/list");
    expect(wrong.status).toBe(401);
    expect(gone.json).toEqual(wrong.json);
    expect(old.json).toEqual(wrong.json);
    expect((await rpc(good.secret, "tools/list")).status).toBe(200);
  });

  it("does not accept a cookie in place of a key", async () => {
    const res = await createApp().request(
      `${BASE_URL}/mcp`,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
          cookie: "better-auth.session_token=abc",
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
      },
      testEnv,
      ctx,
    );
    expect(res.status).toBe(401);
  });
});

describe("host check", () => {
  // On localhost the library already checks the Host header, so use a real-looking site address.
  const SITE = "https://press.example.com";
  async function asHost(secret: string, host: string) {
    return createApp().request(
      `${SITE}/mcp`,
      {
        method: "POST",
        headers: {
          authorization: `Bearer ${secret}`,
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
          host,
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
      },
      { ...env, SITE_URL: SITE },
      ctx,
    );
  }

  it("answers when the Host is this site", async () => {
    const { secret } = await makeKey(ALL);
    expect((await asHost(secret, "press.example.com")).status).toBe(200);
  });

  it("refuses a request whose Host is not this site", async () => {
    const { secret } = await makeKey(ALL);
    const res = await asHost(secret, "evil.example");
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(await res.text()).not.toContain("search_posts");
  });
});

describe("tools/list", () => {
  it("lists the six tools and no publish, send or delete tool", async () => {
    const { secret } = await makeKey(ALL);
    const reply = await rpc(secret, "tools/list");
    const names = ((reply.json.result as { tools: { name: string }[] }).tools ?? [])
      .map((t) => t.name)
      .sort();
    expect(names).toEqual([...TOOL_NAMES].sort());
    for (const name of names) expect(name).not.toMatch(/^(publish|send|delete|approve)/);
  });
});

describe("scopes", () => {
  it("refuses each tool when the key lacks its scope", async () => {
    const { secret } = await makeKey(["subscribers:count"]);
    const post = await createDraft(db(), owner, { title: "A draft" }).then((r) => r.post);
    const calls: [string, Record<string, unknown>][] = [
      ["search_posts", {}],
      ["get_post", { id: post.id }],
      ["create_draft", { title: "x" }],
      ["update_draft", { id: post.id, title: "y" }],
      ["request_publish", { id: post.id }],
      ["list_approvals", {}],
    ];
    for (const [name, args] of calls) {
      const out = await tool(secret, name, args);
      expect(out.isError, name).toBe(true);
    }
    expect(await db().select().from(posts)).toHaveLength(1);
    expect(await db().select().from(approvalRequests)).toHaveLength(0);
  });

  it("allows each tool when the key has its scope", async () => {
    const { secret } = await makeKey(ALL);
    const made = await tool(secret, "create_draft", { title: "Hello", text: "One.\n\nTwo." });
    expect(made.isError).toBe(false);
    const id = (made.data.post as { id: string }).id;
    expect((await tool(secret, "search_posts", {})).data.posts).toHaveLength(1);
    expect((await tool(secret, "get_post", { id })).isError).toBe(false);
    expect((await tool(secret, "update_draft", { id, title: "Hello 2" })).isError).toBe(false);
    expect((await tool(secret, "request_publish", { id })).isError).toBe(false);
    expect((await tool(secret, "list_approvals", {})).isError).toBe(false);
  });
});

describe("drafts", () => {
  it("makes a draft from plain text and keeps markup as text", async () => {
    const { secret } = await makeKey(ALL);
    const made = await tool(secret, "create_draft", {
      title: "T",
      text: "Line <script>x</script>\n\nSecond",
    });
    const id = (made.data.post as { id: string }).id;
    expect((made.data.post as { createdBy: string }).createdBy).toBe("agent");
    const got = await tool(secret, "get_post", { id });
    const md = String(got.data.markdown);
    expect(md).toContain("Second");
    expect(JSON.stringify(got.data.content)).toContain('"type":"paragraph"');
    expect(JSON.stringify(got.data.content)).not.toContain('"script"');
  });

  it("refuses text and content together", async () => {
    const { secret } = await makeKey(ALL);
    const out = await tool(secret, "create_draft", {
      title: "T",
      text: "a",
      content: { type: "doc", content: [] },
    });
    expect(out.isError).toBe(true);
    expect(await db().select().from(posts)).toHaveLength(0);
  });

  it("does not make a second draft on a retry with the same idempotency key", async () => {
    const { secret } = await makeKey(ALL);
    const one = await tool(secret, "create_draft", { title: "T", idempotencyKey: "retry-1" });
    const two = await tool(secret, "create_draft", { title: "T", idempotencyKey: "retry-1" });
    expect((one.data.post as { id: string }).id).toBe((two.data.post as { id: string }).id);
    expect(two.data.created).toBe(false);
    expect(await db().select().from(posts)).toHaveLength(1);
  });

  it("does not let a key edit a draft a person made", async () => {
    const { secret } = await makeKey(ALL);
    const mine = await createDraft(db(), owner, { title: "Person draft" }).then((r) => r.post);
    const out = await tool(secret, "update_draft", { id: mine.id, title: "Changed" });
    expect(out.isError).toBe(true);
    const [row] = await db().select().from(posts);
    expect(row?.title).toBe("Person draft");
  });
});

describe("request_publish", () => {
  it("asks the owner and never publishes", async () => {
    const { secret } = await makeKey(ALL);
    const made = await tool(secret, "create_draft", { title: "T" });
    const id = (made.data.post as { id: string }).id;
    const out = await tool(secret, "request_publish", { id });
    expect(out.data.status).toBe("waiting_for_owner");
    const [row] = await db().select().from(posts);
    expect(row?.status).toBe("draft");
    expect(row?.publishedAt).toBeNull();
    const list = await tool(secret, "list_approvals", {});
    expect(list.data.waiting).toBe(1);
  });

  it("keeps the wanted time and still never publishes", async () => {
    const { secret } = await makeKey(ALL);
    const made = await tool(secret, "create_draft", { title: "T" });
    const id = (made.data.post as { id: string }).id;
    const at = new Date(Date.now() + 3 * 3_600_000).toISOString();
    const out = await tool(secret, "request_publish", { id, scheduledAt: at });
    expect(out.data.status).toBe("waiting_for_owner");
    expect(out.data.scheduledFor).toBe(at);
    expect((await db().select().from(posts))[0]?.status).toBe("draft");
  });

  it("refuses a time in the past", async () => {
    const { secret } = await makeKey(ALL);
    const made = await tool(secret, "create_draft", { title: "T" });
    const id = (made.data.post as { id: string }).id;
    const out = await tool(secret, "request_publish", {
      id,
      scheduledAt: "2020-01-01T00:00:00.000Z",
    });
    expect(out.isError).toBe(true);
    expect(await db().select().from(approvalRequests)).toHaveLength(0);
  });
});

describe("list_approvals", () => {
  it("shows only the requests this key made", async () => {
    const a = await makeKey(ALL);
    const b = await makeKey(ALL);
    const one = await tool(a.secret, "create_draft", { title: "A" });
    await tool(a.secret, "request_publish", { id: (one.data.post as { id: string }).id });
    const mine = await tool(a.secret, "list_approvals", {});
    const theirs = await tool(b.secret, "list_approvals", {});
    expect(mine.data.approvals).toHaveLength(1);
    expect(theirs.data.approvals).toHaveLength(0);
  });
});
