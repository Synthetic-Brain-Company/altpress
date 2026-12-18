import { env } from "cloudflare:test";
import { createAuth } from "@altpress/auth";
import {
  type Actor,
  createAgentKey,
  purgeTrash,
  readContentVersion,
  TRASH_DAYS,
} from "@altpress/core";
import { activityEntries, createDb, eq, posts, postTags, user } from "@altpress/db";
import { createTestOutbox } from "@altpress/email";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { runClock } from "../src/clock";
import { resetDatabase } from "./migrate";

const BASE_URL = "http://localhost:8787";
const AUTH_SECRET = "made-up-test-secret-that-is-long-enough-123456";
const MASTER_KEY = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
const testEnv = { ...env, SITE_URL: BASE_URL, BETTER_AUTH_SECRET: AUTH_SECRET, MASTER_KEY };
const db = () => createDb(env.DB);
const owner: Actor = { type: "user", id: "usr_00000000000000000000000a", role: "owner" };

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

function call(
  path: string,
  init: { cookie?: string; bearer?: string; method?: string; body?: unknown } = {},
) {
  const headers: Record<string, string> = {};
  if (init.cookie) headers.cookie = init.cookie;
  if (init.bearer) headers.authorization = `Bearer ${init.bearer}`;
  const method = init.method ?? "GET";
  const hasBody = method !== "GET" && method !== "DELETE";
  if (hasBody) headers["content-type"] = "application/json";
  return createApp().request(
    `${BASE_URL}/api/v1${path}`,
    { method, headers, body: hasBody ? JSON.stringify(init.body ?? {}) : undefined },
    testEnv,
  );
}

async function newDraft(cookie: string, title = "A draft", tags: string[] = []) {
  const response = await call("/posts", { cookie, method: "POST", body: { title, tags } });
  return ((await response.json()) as { id: string }).id;
}

const DAY = 86_400_000;
async function deletedDaysAgo(id: string, days: number) {
  await db()
    .update(posts)
    .set({ deletedAt: new Date(Date.now() - days * DAY) })
    .where(eq(posts.id, id));
}
async function row(id: string) {
  const [found] = await db().select().from(posts).where(eq(posts.id, id));
  return found;
}

beforeEach(resetDatabase);

describe("GET /api/v1/posts/trash", () => {
  it("lists deleted posts, newest deletion first, with the day each goes for good", async () => {
    const cookie = await signIn("owner@example.com", "owner");
    const first = await newDraft(cookie, "First");
    const second = await newDraft(cookie, "Second");
    await newDraft(cookie, "Kept");
    await call(`/posts/${first}`, { cookie, method: "DELETE" });
    await call(`/posts/${second}`, { cookie, method: "DELETE" });
    await deletedDaysAgo(first, 3);
    const response = await call("/posts/trash", { cookie });
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      data: { id: string; title: string; deletedAt: string; purgeAt: string }[];
      nextCursor: string | null;
    };
    expect(body.data.map((item) => item.title)).toEqual(["Second", "First"]);
    const old = body.data[1];
    expect(new Date(old?.purgeAt ?? "").getTime() - new Date(old?.deletedAt ?? "").getTime()).toBe(
      TRASH_DAYS * DAY,
    );
    expect(body.nextCursor).toBeNull();
    // The normal list never shows them.
    const list = (await (await call("/posts", { cookie })).json()) as { data: { id: string }[] };
    expect(list.data.map((item) => item.id)).not.toContain(first);
  });

  it("pages with a cursor", async () => {
    const cookie = await signIn("owner@example.com", "owner");
    const ids = [
      await newDraft(cookie, "A"),
      await newDraft(cookie, "B"),
      await newDraft(cookie, "C"),
    ];
    for (const [index, id] of ids.entries()) {
      await call(`/posts/${id}`, { cookie, method: "DELETE" });
      await deletedDaysAgo(id, 3 - index);
    }
    const one = (await (await call("/posts/trash?limit=2", { cookie })).json()) as {
      data: { title: string }[];
      nextCursor: string | null;
    };
    expect(one.data.map((item) => item.title)).toEqual(["C", "B"]);
    expect(one.nextCursor).not.toBeNull();
    const two = (await (
      await call(`/posts/trash?limit=2&cursor=${one.nextCursor}`, { cookie })
    ).json()) as { data: { title: string }[]; nextCursor: string | null };
    expect(two.data.map((item) => item.title)).toEqual(["A"]);
    expect(two.nextCursor).toBeNull();
    expect((await call("/posts/trash?cursor=nonsense", { cookie })).status).toBe(400);
    expect((await call("/posts/trash?limit=0", { cookie })).status).toBe(400);
  });

  it("is for an owner or editor only, and a key gets nothing", async () => {
    const editor = await signIn("editor@example.com", "editor");
    expect((await call("/posts/trash", { cookie: editor })).status).toBe(200);
    const author = await signIn("author@example.com", "author");
    expect((await call("/posts/trash", { cookie: author })).status).toBe(403);
    expect((await call("/posts/trash")).status).toBe(401);
    const { secret } = await createAgentKey(db(), owner, {
      name: "Reader",
      scopes: ["posts:read", "drafts:write"],
    });
    expect((await call("/posts/trash", { bearer: secret })).status).toBe(403);
  });
});

describe("POST /api/v1/posts/{id}/restore", () => {
  it("brings a deleted draft back and records it", async () => {
    const cookie = await signIn("owner@example.com", "owner");
    const id = await newDraft(cookie, "Back again", ["Notes"]);
    await call(`/posts/${id}`, { cookie, method: "DELETE" });
    expect((await call(`/posts/${id}`, { cookie })).status).toBe(404);
    const response = await call(`/posts/${id}/restore`, { cookie, method: "POST" });
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      id: string;
      status: string;
      tags: { name: string }[];
    };
    expect(body.status).toBe("draft");
    expect(body.tags.map((tag) => tag.name)).toEqual(["Notes"]);
    expect((await call(`/posts/${id}`, { cookie })).status).toBe(200);
    expect(
      ((await (await call("/posts/trash", { cookie })).json()) as { data: unknown[] }).data,
    ).toEqual([]);
    const log = await db().select().from(activityEntries);
    const entry = log.find((item) => item.action === "post.restored");
    expect(entry?.targetId).toBe(id);
    expect(JSON.parse(entry?.details ?? "{}")).toEqual({ wasStatus: "draft" });
  });

  it("brings a live post back as a draft, off the site, without touching the site cache version", async () => {
    const cookie = await signIn("owner@example.com", "owner");
    const id = await newDraft(cookie, "Was live");
    await call(`/posts/${id}/publish`, { cookie, method: "POST" });
    await call(`/posts/${id}`, { cookie, method: "DELETE" });
    const version = await readContentVersion(db());
    const response = await call(`/posts/${id}/restore`, { cookie, method: "POST" });
    expect(await readContentVersion(db())).toBe(version);
    const body = (await response.json()) as {
      status: string;
      delivery: string;
      publishedAt: string | null;
    };
    expect(body).toMatchObject({ status: "draft", delivery: "none", publishedAt: null });
    const stored = await row(id);
    expect(stored?.status).toBe("draft");
    expect(stored?.deletedAt).toBeNull();
    expect(stored?.publishedAt).toBeNull();
  });

  it("brings a scheduled post back as a draft with no time", async () => {
    const cookie = await signIn("owner@example.com", "owner");
    const id = await newDraft(cookie, "Was set");
    const at = new Date(Date.now() + 3 * DAY).toISOString();
    await call(`/posts/${id}/publish`, { cookie, method: "POST", body: { scheduledAt: at } });
    await call(`/posts/${id}`, { cookie, method: "DELETE" });
    await call(`/posts/${id}/restore`, { cookie, method: "POST" });
    const stored = await row(id);
    expect(stored?.status).toBe("draft");
    expect(stored?.scheduledAt).toBeNull();
  });

  it("answers 404 for a post that is not in the trash, and 403 or 401 without the right", async () => {
    const cookie = await signIn("owner@example.com", "owner");
    const id = await newDraft(cookie, "Never deleted");
    expect((await call(`/posts/${id}/restore`, { cookie, method: "POST" })).status).toBe(404);
    expect((await call("/posts/pst_nope/restore", { cookie, method: "POST" })).status).toBe(404);
    await call(`/posts/${id}`, { cookie, method: "DELETE" });
    expect((await call(`/posts/${id}/restore`, { method: "POST" })).status).toBe(401);
    const author = await signIn("author@example.com", "author");
    expect((await call(`/posts/${id}/restore`, { cookie: author, method: "POST" })).status).toBe(
      403,
    );
    const { secret } = await createAgentKey(db(), owner, {
      name: "Writer",
      scopes: ["posts:read", "drafts:write", "publish:request"],
    });
    expect((await call(`/posts/${id}/restore`, { bearer: secret, method: "POST" })).status).toBe(
      403,
    );
    expect((await row(id))?.deletedAt).not.toBeNull();
  });

  it("restores a post once: a second restore is 404", async () => {
    const cookie = await signIn("owner@example.com", "owner");
    const id = await newDraft(cookie);
    await call(`/posts/${id}`, { cookie, method: "DELETE" });
    expect((await call(`/posts/${id}/restore`, { cookie, method: "POST" })).status).toBe(200);
    expect((await call(`/posts/${id}/restore`, { cookie, method: "POST" })).status).toBe(404);
  });
});

describe("purgeTrash", () => {
  it("removes posts deleted 30 days ago or more, and only those", async () => {
    const cookie = await signIn("owner@example.com", "owner");
    const old = await newDraft(cookie, "Old", ["Gone"]);
    const edge = await newDraft(cookie, "Just under");
    const fresh = await newDraft(cookie, "Fresh");
    const kept = await newDraft(cookie, "Kept");
    for (const id of [old, edge, fresh]) await call(`/posts/${id}`, { cookie, method: "DELETE" });
    await deletedDaysAgo(old, TRASH_DAYS);
    await deletedDaysAgo(edge, TRASH_DAYS - 1);
    expect(await purgeTrash(db())).toBe(1);
    expect(await row(old)).toBeUndefined();
    expect(await row(edge)).toBeDefined();
    expect(await row(fresh)).toBeDefined();
    expect(await row(kept)).toBeDefined();
    // Its tag links went with it. The tag stays.
    expect(await db().select().from(postTags).where(eq(postTags.postId, old))).toEqual([]);
    const log = await db().select().from(activityEntries);
    const entry = log.find((item) => item.action === "post.purged");
    expect(entry).toMatchObject({ targetId: old, actorType: "system" });
    // A second run finds nothing, and the log has one entry.
    expect(await purgeTrash(db())).toBe(0);
    expect(log.filter((item) => item.action === "post.purged")).toHaveLength(1);
  });

  it("never removes a post that is not deleted, however old", async () => {
    const cookie = await signIn("owner@example.com", "owner");
    const id = await newDraft(cookie, "Old but alive");
    await db()
      .update(posts)
      .set({
        createdAt: new Date(Date.now() - 400 * DAY),
        updatedAt: new Date(Date.now() - 400 * DAY),
      })
      .where(eq(posts.id, id));
    expect(await purgeTrash(db())).toBe(0);
    expect(await row(id)).toBeDefined();
  });

  it("does not remove a post that was restored", async () => {
    const cookie = await signIn("owner@example.com", "owner");
    const id = await newDraft(cookie);
    await call(`/posts/${id}`, { cookie, method: "DELETE" });
    await deletedDaysAgo(id, 40);
    await call(`/posts/${id}/restore`, { cookie, method: "POST" });
    expect(await purgeTrash(db())).toBe(0);
    expect(await row(id)).toBeDefined();
  });

  it("does not remove a post that is restored after the purge picked it", async () => {
    const cookie = await signIn("owner@example.com", "owner");
    const id = await newDraft(cookie);
    await call(`/posts/${id}`, { cookie, method: "DELETE" });
    await deletedDaysAgo(id, 40);
    // A person restores the post in the moment between the purge's look and its delete.
    const racing = db();
    const realBatch = racing.batch.bind(racing);
    racing.batch = (async (...args: Parameters<typeof realBatch>) => {
      await call(`/posts/${id}/restore`, { cookie, method: "POST" });
      return realBatch(...args);
    }) as unknown as typeof racing.batch;
    expect(await purgeTrash(racing)).toBe(0);
    expect((await row(id))?.deletedAt).toBeNull();
  });

  it("works through at most 50 posts a run and finishes the rest on the next run", async () => {
    const cookie = await signIn("owner@example.com", "owner");
    const now = new Date();
    const ids: string[] = [];
    for (let index = 0; index < 52; index += 1) ids.push(await newDraft(cookie, `Post ${index}`));
    for (let index = 0; index < ids.length; index += 25) {
      await Promise.all(
        ids
          .slice(index, index + 25)
          .map((id) => call(`/posts/${id}`, { cookie, method: "DELETE" })),
      );
    }
    await db()
      .update(posts)
      .set({ deletedAt: new Date(now.getTime() - 31 * DAY) });
    expect(await purgeTrash(db(), now)).toBe(50);
    expect(await purgeTrash(db(), now)).toBe(2);
    expect(await db().select().from(posts)).toEqual([]);
  });
});

describe("the 5-minute clock", () => {
  it("removes old trash and still publishes a due post", async () => {
    const cookie = await signIn("owner@example.com", "owner");
    const old = await newDraft(cookie, "Old");
    const due = await newDraft(cookie, "Due");
    await call(`/posts/${old}`, { cookie, method: "DELETE" });
    await deletedDaysAgo(old, TRASH_DAYS + 1);
    const at = new Date(Date.now() + 3_600_000).toISOString();
    await call(`/posts/${due}/publish`, { cookie, method: "POST", body: { scheduledAt: at } });
    await runClock(db(), new Date(Date.now() + 2 * 3_600_000));
    expect(await row(old)).toBeUndefined();
    expect((await row(due))?.status).toBe("published");
  });
});
