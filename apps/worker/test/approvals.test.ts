import { env } from "cloudflare:test";
import { createAuth } from "@altpress/auth";
import { type Actor, createAgentKey, decideApproval, gate, listApprovals } from "@altpress/core";
import { activityEntries, approvalRequests, createDb, eq, user } from "@altpress/db";
import { createTestOutbox } from "@altpress/email";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { resetDatabase } from "./migrate";

const BASE_URL = "http://localhost:8787";
const AUTH_SECRET = "made-up-test-secret-that-is-long-enough-123456";
const MASTER_KEY = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
const testEnv = { ...env, SITE_URL: BASE_URL, BETTER_AUTH_SECRET: AUTH_SECRET, MASTER_KEY };
const db = () => createDb(env.DB);

const owner: Actor = { type: "user", id: "usr_00000000000000000000000a", role: "owner" };
const keyA: Actor = {
  type: "agent_key",
  id: "key_00000000000000000000000a",
  scopes: ["publish:request", "send:request", "approvals:read"],
};
const keyB: Actor = {
  type: "agent_key",
  id: "key_00000000000000000000000b",
  scopes: ["publish:request", "approvals:read"],
};
const keyNoRead: Actor = {
  type: "agent_key",
  id: "key_00000000000000000000000c",
  scopes: ["publish:request"],
};

async function signIn(email: string, role: "owner" | "editor" | "author") {
  await db().insert(user).values({ name: "Example Person", email, emailVerified: true, role });
  const outbox = createTestOutbox({ ENV: "test" });
  const auth = createAuth({ db: db(), email: outbox, secret: AUTH_SECRET, baseURL: BASE_URL });
  const headers = new Headers({ origin: BASE_URL, host: "localhost:8787" });
  await auth.api.signInMagicLink({ body: { email }, headers });
  const url = outbox.messages.at(-1)?.text.match(/https?:\/\/\S+/)?.[0] ?? "";
  const token = new URL(url || BASE_URL).searchParams.get("token") ?? "";
  const response = await auth.api.magicLinkVerify({ query: { token }, headers, asResponse: true });
  const cookie = response.headers
    .getSetCookie()
    .map((line) => line.split(";")[0])
    .filter((pair) => pair?.includes("session_token"))
    .join("; ");
  expect(cookie).not.toBe("");
  return cookie;
}

function request(path: string, init: { cookie?: string; bearer?: string; method?: string } = {}) {
  const headers: Record<string, string> = {};
  // Every write needs a JSON body. An empty object is enough for approve and reject.
  if (init.method === "POST") headers["content-type"] = "application/json";
  if (init.cookie) headers.cookie = init.cookie;
  if (init.bearer) headers.authorization = `Bearer ${init.bearer}`;
  return createApp().request(
    `${BASE_URL}/api/v1${path}`,
    { method: init.method ?? "GET", headers, body: init.method === "POST" ? "{}" : undefined },
    testEnv,
  );
}

async function ask(actor: Actor, targetId: string, title = "Issue 13") {
  const result = await gate(db(), actor, "posts.publish", {
    targetType: "post",
    targetId,
    title,
    willHappen: "It goes live on the site.",
    preview: "Hello <b>reader</b>",
  });
  if (result.outcome !== "waiting") throw new Error("Expected a waiting request.");
  return result.approval;
}

async function refusal(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    return error as { code: string; field: string | null };
  }
  throw new Error("Expected a refusal.");
}

/** Gives each request a creation time one minute apart, so the order does not depend on the clock. */
async function spaceOut(ids: string[]) {
  const start = Date.now() - 3_600_000;
  for (const [index, id] of ids.entries()) {
    await db()
      .update(approvalRequests)
      .set({ createdAt: new Date(start + index * 60_000) })
      .where(eq(approvalRequests.id, id));
  }
}

beforeEach(resetDatabase);

describe("requests", () => {
  it("rejects a bad request with the field named, and saves nothing", async () => {
    const bad = [
      [{ title: "" }, "title"],
      [{ title: "x".repeat(201) }, "title"],
      [{ title: "Bad\u0007" }, "title"],
      [{ willHappen: "" }, "willHappen"],
      [{ willHappen: "x".repeat(501) }, "willHappen"],
      [{ targetType: "Post!" }, "targetType"],
      [{ targetId: "has spaces" }, "targetId"],
      [{ preview: "x".repeat(4001) }, "preview"],
      [{ preview: "bell\u0007" }, "preview"],
    ] as const;
    for (const [change, field] of bad) {
      const error = await refusal(
        gate(db(), keyA, "posts.publish", {
          targetType: "post",
          targetId: "pst_one",
          title: "A title",
          willHappen: "It goes live.",
          ...change,
        }),
      );
      expect(error).toMatchObject({ code: "invalid_input", field });
    }
    expect(await db().select().from(approvalRequests)).toHaveLength(0);
  });

  it("keeps line breaks in a preview, and stores text from a key as plain text", async () => {
    const result = await gate(db(), keyA, "posts.publish", {
      targetType: "post",
      targetId: "pst_one",
      title: "A title",
      willHappen: "It goes live.",
      preview: "Line one\nLine two\t<script>alert(1)</script>",
    });
    expect(result.outcome === "waiting" && result.approval.preview).toBe(
      "Line one\nLine two\t<script>alert(1)</script>",
    );
  });

  it("runs out after 7 days", async () => {
    const approval = await ask(keyA, "pst_one");
    const days = (approval.expiresAt.getTime() - approval.createdAt.getTime()) / 86_400_000;
    expect(days).toBeCloseTo(7, 3);
  });
});

describe("listing", () => {
  it("shows the waiting queue newest first, with the key's name and a count", async () => {
    const { key } = await createAgentKey(db(), owner, {
      name: "Claude desktop",
      scopes: ["publish:request"],
    });
    const asker: Actor = { type: "agent_key", id: key.id, scopes: ["publish:request"] };
    const first = await ask(asker, "pst_one", "First");
    const second = await ask(asker, "pst_two", "Second");
    await spaceOut([first.id, second.id]);
    const list = await listApprovals(db(), owner);
    expect(list.items.map((item) => item.title)).toEqual(["Second", "First"]);
    expect(list.items[0]?.requestedByName).toBe("Claude desktop");
    expect(list.counts.waiting).toBe(2);
  });

  it("takes decided and expired requests out of the queue, and finds them by status", async () => {
    const a = await ask(keyA, "pst_a");
    const b = await ask(keyA, "pst_b");
    const c = await ask(keyA, "pst_c");
    await spaceOut([a.id, b.id, c.id]);
    await decideApproval(db(), owner, a.id, "approved");
    await decideApproval(db(), owner, b.id, "rejected");
    await db()
      .update(approvalRequests)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(approvalRequests.id, c.id));

    const waiting = await listApprovals(db(), owner);
    expect(waiting.items).toHaveLength(0);
    expect(waiting.counts.waiting).toBe(0);
    expect(
      (await listApprovals(db(), owner, { status: "approved" })).items.map((i) => i.id),
    ).toEqual([a.id]);
    expect(
      (await listApprovals(db(), owner, { status: "rejected" })).items.map((i) => i.id),
    ).toEqual([b.id]);
    const all = (await listApprovals(db(), owner, { status: "all" })).items;
    expect(all.map((item) => item.status)).toEqual(["expired", "rejected", "approved"]);
  });

  it("pages with a cursor and no repeats", async () => {
    const ids = [];
    for (let index = 0; index < 5; index++) ids.push((await ask(keyA, `pst_${index}`)).id);
    await spaceOut(ids);
    const seen: string[] = [];
    let cursor: string | undefined;
    let pages = 0;
    do {
      const page = await listApprovals(db(), owner, { limit: 2, cursor });
      seen.push(...page.items.map((item) => item.id));
      cursor = page.nextCursor ?? undefined;
      pages++;
    } while (cursor);
    expect(pages).toBe(3);
    expect(seen).toEqual([...ids].reverse());
  });

  it("shows a key only its own requests, and only with approvals:read", async () => {
    await ask(keyA, "pst_a");
    await ask(keyB, "pst_b");
    expect((await listApprovals(db(), keyA)).items.map((item) => item.requestedById)).toEqual([
      keyA.type === "agent_key" ? keyA.id : "",
    ]);
    expect((await listApprovals(db(), keyB)).counts.waiting).toBe(1);
    expect((await refusal(listApprovals(db(), keyNoRead))).code).toBe("not_allowed");
  });

  it("refuses a status or cursor it does not know", async () => {
    expect((await refusal(listApprovals(db(), owner, { status: "maybe" }))).field).toBe("status");
    expect((await refusal(listApprovals(db(), owner, { cursor: "nonsense" }))).field).toBe(
      "cursor",
    );
  });
});

describe("the approvals routes", () => {
  it("need a signed-in owner or editor, and never take a key", async () => {
    const approval = await ask(keyA, "pst_one");
    expect((await request("/approvals")).status).toBe(401);
    expect((await request("/approvals", { bearer: "ap_madeUpKeyThatIsNotReal" })).status).toBe(401);
    expect(
      (
        await request(`/approvals/${approval.id}/approve`, {
          method: "POST",
          bearer: "ap_madeUpKeyThatIsNotReal",
        })
      ).status,
    ).toBe(401);
    const authorCookie = await signIn("author@example.com", "author");
    expect((await request("/approvals", { cookie: authorCookie })).status).toBe(403);
    expect(
      (await request(`/approvals/${approval.id}/approve`, { cookie: authorCookie, method: "POST" }))
        .status,
    ).toBe(403);
    const [row] = await db().select().from(approvalRequests);
    expect(row?.status).toBe("waiting");
  });

  it("lets an editor list and decide", async () => {
    const cookie = await signIn("editor@example.com", "editor");
    const approval = await ask(keyA, "pst_one");
    const list = await request("/approvals", { cookie });
    expect(list.status).toBe(200);
    const body = (await list.json()) as {
      data: { id: string; status: string; requestedBy: { type: string } }[];
      counts: { waiting: number };
    };
    expect(body.data.map((item) => item.id)).toEqual([approval.id]);
    expect(body.data[0]?.requestedBy.type).toBe("agent_key");
    expect(body.counts.waiting).toBe(1);

    const approved = await request(`/approvals/${approval.id}/approve`, { cookie, method: "POST" });
    expect(approved.status).toBe(200);
    expect(((await approved.json()) as { status: string }).status).toBe("approved");
  });

  it("answers 409 on a second decision and 404 on an unknown ID", async () => {
    const cookie = await signIn("owner@example.com", "owner");
    const approval = await ask(keyA, "pst_one");
    expect(
      (await request(`/approvals/${approval.id}/reject`, { cookie, method: "POST" })).status,
    ).toBe(200);
    const again = await request(`/approvals/${approval.id}/approve`, { cookie, method: "POST" });
    expect(again.status).toBe(409);
    expect(((await again.json()) as { error: { code: string } }).error.code).toBe("conflict");
    expect(
      (await request("/approvals/apr_doesNotExist/approve", { cookie, method: "POST" })).status,
    ).toBe(404);
  });

  it("answers bad filters with the one error shape", async () => {
    const cookie = await signIn("owner@example.com", "owner");
    for (const [query, field] of [
      ["?status=maybe", "status"],
      ["?cursor=nonsense", "cursor"],
      ["?limit=0", "limit"],
    ]) {
      const response = await request(`/approvals${query}`, { cookie });
      expect(response.status).toBe(400);
      expect(((await response.json()) as { error: { field: string } }).error.field).toBe(field);
    }
  });

  it("logs who decided, by ID", async () => {
    const cookie = await signIn("owner@example.com", "owner");
    const approval = await ask(keyA, "pst_one");
    await request(`/approvals/${approval.id}/approve`, { cookie, method: "POST" });
    const log = await db().select().from(activityEntries);
    const entry = log.find((item) => item.action === "approval.approved");
    expect(entry).toMatchObject({ actorType: "user", targetId: approval.id });
    expect(entry?.actorId).toMatch(/^usr_/);
  });
});
