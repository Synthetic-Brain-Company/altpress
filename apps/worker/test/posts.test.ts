import { env } from "cloudflare:test";
import { createAuth } from "@altpress/auth";
import { type Actor, createDraft, listPosts } from "@altpress/core";
import { activityEntries, createDb, eq, posts, user } from "@altpress/db";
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
const editor: Actor = { type: "user", id: "usr_00000000000000000000000b", role: "editor" };
const author: Actor = { type: "user", id: "usr_00000000000000000000000c", role: "author" };
const otherAuthor: Actor = { type: "user", id: "usr_00000000000000000000000d", role: "author" };
const reader: Actor = { type: "user", id: "usr_00000000000000000000000e", role: "reader" };
const writerKey: Actor = {
  type: "agent_key",
  id: "key_000000000000000000000001",
  scopes: ["drafts:write"],
};
const readerKey: Actor = {
  type: "agent_key",
  id: "key_000000000000000000000002",
  scopes: ["posts:read"],
};
const bothKey: Actor = {
  type: "agent_key",
  id: "key_000000000000000000000003",
  scopes: ["drafts:write", "posts:read"],
};
const publishOnlyKey: Actor = {
  type: "agent_key",
  id: "key_000000000000000000000004",
  scopes: ["publish:request"],
};
const system: Actor = { type: "system" };

async function signIn(email: string, role: "owner" | "editor" | "author" | "reader") {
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

function request(
  path: string,
  init: { cookie?: string; method?: string; body?: unknown; headers?: Record<string, string> } = {},
) {
  const headers: Record<string, string> = { ...init.headers };
  if (init.cookie) headers.cookie = init.cookie;
  if (init.body !== undefined) headers["content-type"] = "application/json";
  return createApp().request(
    `${BASE_URL}/api/v1${path}`,
    {
      method: init.method ?? "GET",
      headers,
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    },
    testEnv,
  );
}

async function refusal(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    return error as { code: string; field: string | null };
  }
  throw new Error("Expected a refusal.");
}

/** Gives each post an edit time one minute apart, so the order does not depend on the clock. */
async function spaceOut(ids: string[]) {
  const start = Date.UTC(2026, 11, 1);
  for (const [index, id] of ids.entries()) {
    await db()
      .update(posts)
      .set({ updatedAt: new Date(start + index * 60_000) })
      .where(eq(posts.id, id));
  }
}

beforeEach(resetDatabase);

describe("making a draft", () => {
  it("makes a draft that goes nowhere, with a slug and an empty document", async () => {
    const { post, created } = await createDraft(db(), owner, { title: "  Why Delhi rents jump  " });
    expect(created).toBe(true);
    expect(post).toMatchObject({
      title: "Why Delhi rents jump",
      slug: "why-delhi-rents-jump",
      status: "draft",
      delivery: "none",
      createdBy: "person",
      publishedAt: null,
      scheduledAt: null,
    });
    expect(post.id).toMatch(/^pst_[0-9A-Za-z]{24}$/);
    const [row] = await db().select().from(posts);
    expect(JSON.parse(row?.content ?? "")).toEqual({ type: "doc", content: [] });
  });

  it("lets owner, editor, author and a key with drafts:write make drafts, and nobody else", async () => {
    for (const actor of [owner, editor, author, writerKey, bothKey]) {
      expect((await createDraft(db(), actor, { title: "Hello" })).created).toBe(true);
    }
    for (const actor of [reader, readerKey, publishOnlyKey, system]) {
      expect((await refusal(createDraft(db(), actor, { title: "Hello" }))).code).toBe(
        "not_allowed",
      );
    }
    expect(await db().select().from(posts)).toHaveLength(5);
  });

  it("says Agent draft for a key, and never makes a live post", async () => {
    const { post } = await createDraft(db(), writerKey, { title: "From an agent" });
    expect(post.createdBy).toBe("agent");
    expect(post.status).toBe("draft");
  });

  it("gives every draft its own slug", async () => {
    const slugs = [];
    for (let index = 0; index < 3; index++) {
      slugs.push((await createDraft(db(), owner, { title: "Same title" })).post.slug);
    }
    expect(new Set(slugs).size).toBe(3);
    expect(slugs[0]).toBe("same-title");
    expect((await createDraft(db(), owner, { title: "₹ !!!" })).post.slug).toBe("post");
  });

  it("refuses a bad title, subtitle or document with the field named", async () => {
    const cases: [Parameters<typeof createDraft>[2], string][] = [
      [{ title: "   " }, "title"],
      [{ title: "x".repeat(201) }, "title"],
      [{ title: "Bad\u0007title" }, "title"],
      [{ title: "Ok", subtitle: "x".repeat(301) }, "subtitle"],
      [{ title: "Ok", content: "<p>raw html</p>" }, "content"],
      [{ title: "Ok", content: { type: "paragraph" } }, "content"],
      [{ title: "Ok", content: [] }, "content"],
      [{ title: "Ok", content: { type: "doc", content: ["x".repeat(1_000_001)] } }, "content"],
    ];
    for (const [input, field] of cases) {
      const error = await refusal(createDraft(db(), owner, input));
      expect(error.code).toBe("invalid_input");
      expect(error.field).toBe(field);
    }
    expect(await db().select().from(posts)).toHaveLength(0);
  });

  it("writes an activity entry that names the post and not its title", async () => {
    const { post } = await createDraft(db(), writerKey, { title: "A private title" });
    const entries = await db().select().from(activityEntries);
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      action: "post.draft_created",
      actorType: "agent_key",
      actorId: writerKey.type === "agent_key" ? writerKey.id : "",
      targetType: "post",
      targetId: post.id,
    });
    expect(JSON.stringify(entries)).not.toContain("A private title");
  });

  it("gives back the first draft when the same Idempotency-Key comes again", async () => {
    const first = await createDraft(db(), owner, { title: "Once", idempotencyKey: "retry-1" });
    const second = await createDraft(db(), owner, { title: "Once", idempotencyKey: "retry-1" });
    expect(first.created).toBe(true);
    expect(second.created).toBe(false);
    expect(second.post.id).toBe(first.post.id);
    // Another person with the same key text gets their own draft.
    const other = await createDraft(db(), editor, { title: "Once", idempotencyKey: "retry-1" });
    expect(other.created).toBe(true);
    expect(await db().select().from(posts)).toHaveLength(2);
    expect(await db().select().from(activityEntries)).toHaveLength(2);
  });
});

describe("listing posts", () => {
  it("shows a person all posts, and an author only their own", async () => {
    await createDraft(db(), author, { title: "Mine" });
    await createDraft(db(), otherAuthor, { title: "Theirs" });
    await createDraft(db(), editor, { title: "Editor's" });

    expect((await listPosts(db(), owner)).items).toHaveLength(3);
    expect((await listPosts(db(), editor)).items).toHaveLength(3);
    const mine = await listPosts(db(), author);
    expect(mine.items.map((post) => post.title)).toEqual(["Mine"]);
    expect(mine.counts.all).toBe(1);
  });

  it("lets a key read only with posts:read, and refuses readers and the system", async () => {
    await createDraft(db(), owner, { title: "One" });
    expect((await listPosts(db(), readerKey)).items).toHaveLength(1);
    expect((await listPosts(db(), bothKey)).items).toHaveLength(1);
    for (const actor of [writerKey, publishOnlyKey, reader, system]) {
      expect((await refusal(listPosts(db(), actor))).code).toBe("not_allowed");
    }
  });

  it("never shows a deleted post", async () => {
    const { post } = await createDraft(db(), owner, { title: "Gone" });
    await createDraft(db(), owner, { title: "Here" });
    await db().update(posts).set({ deletedAt: new Date() }).where(eq(posts.id, post.id));
    const list = await listPosts(db(), owner);
    expect(list.items.map((item) => item.title)).toEqual(["Here"]);
    expect(list.counts.all).toBe(1);
  });

  it("filters by status and counts every status", async () => {
    const draft = (await createDraft(db(), owner, { title: "D" })).post;
    const scheduled = (await createDraft(db(), owner, { title: "S" })).post;
    const live = (await createDraft(db(), owner, { title: "P" })).post;
    await db()
      .update(posts)
      .set({ status: "scheduled", scheduledAt: new Date() })
      .where(eq(posts.id, scheduled.id));
    await db()
      .update(posts)
      .set({ status: "published", publishedAt: new Date() })
      .where(eq(posts.id, live.id));

    const all = await listPosts(db(), owner);
    expect(all.counts).toEqual({ all: 3, draft: 1, scheduled: 1, published: 1 });
    expect((await listPosts(db(), owner, { status: "draft" })).items.map((p) => p.id)).toEqual([
      draft.id,
    ]);
    expect((await listPosts(db(), owner, { status: "scheduled" })).items.map((p) => p.id)).toEqual([
      scheduled.id,
    ]);
    expect((await listPosts(db(), owner, { status: "published" })).items.map((p) => p.id)).toEqual([
      live.id,
    ]);
    // The counts stay the same when a tab is chosen.
    expect((await listPosts(db(), owner, { status: "draft" })).counts).toEqual(all.counts);
    expect((await refusal(listPosts(db(), owner, { status: "trash" }))).field).toBe("status");
  });

  it("searches titles and subtitles, and treats % and _ as letters", async () => {
    await createDraft(db(), owner, { title: "Gold at 1.3 lakh", subtitle: "Who is buying" });
    await createDraft(db(), owner, { title: "The UPI fee" });
    await createDraft(db(), owner, { title: "100% sure_thing" });
    const titles = async (search: string) =>
      (await listPosts(db(), owner, { search })).items.map((post) => post.title).sort();
    expect(await titles("gold")).toEqual(["Gold at 1.3 lakh"]);
    expect(await titles("buying")).toEqual(["Gold at 1.3 lakh"]);
    expect(await titles("%")).toEqual(["100% sure_thing"]);
    expect(await titles("_")).toEqual(["100% sure_thing"]);
    expect(await titles("nothing here")).toEqual([]);
    expect((await refusal(listPosts(db(), owner, { search: "x".repeat(101) }))).field).toBe("q");
  });

  it("pages newest edit first with a cursor and no repeats", async () => {
    const ids: string[] = [];
    for (let index = 0; index < 5; index++) {
      ids.push((await createDraft(db(), owner, { title: `Post ${index}` })).post.id);
    }
    await spaceOut(ids);

    const seen: string[] = [];
    let cursor: string | undefined;
    let pages = 0;
    do {
      const page = await listPosts(db(), owner, { limit: 2, cursor });
      seen.push(...page.items.map((post) => post.title));
      cursor = page.nextCursor ?? undefined;
      pages++;
    } while (cursor);
    expect(pages).toBe(3);
    expect(seen).toEqual(["Post 4", "Post 3", "Post 2", "Post 1", "Post 0"]);
  });

  it("keeps the order when two posts have the same edit time", async () => {
    const ids = [
      (await createDraft(db(), owner, { title: "A" })).post.id,
      (await createDraft(db(), owner, { title: "B" })).post.id,
      (await createDraft(db(), owner, { title: "C" })).post.id,
    ];
    await db()
      .update(posts)
      .set({ updatedAt: new Date(Date.UTC(2026, 11, 1)) });
    const first = await listPosts(db(), owner, { limit: 2 });
    const second = await listPosts(db(), owner, {
      limit: 2,
      cursor: first.nextCursor ?? undefined,
    });
    const seen = [...first.items, ...second.items].map((post) => post.id);
    expect(new Set(seen).size).toBe(3);
    expect(seen.sort()).toEqual([...ids].sort());
    expect(second.nextCursor).toBeNull();
  });

  it("refuses a cursor that is not ours", async () => {
    for (const cursor of ["nonsense", btoa("1:'; drop"), ""]) {
      if (cursor === "") continue;
      expect((await refusal(listPosts(db(), owner, { cursor }))).field).toBe("cursor");
    }
  });

  it("does not send the text in a list", async () => {
    await createDraft(db(), owner, { title: "With text", content: { type: "doc", content: [] } });
    const [item] = (await listPosts(db(), owner)).items;
    expect(Object.keys(item ?? {})).not.toContain("content");
  });
});

describe("the posts routes", () => {
  it("needs a session, and refuses readers and agent keys", async () => {
    expect((await request("/posts")).status).toBe(401);
    expect((await request("/posts", { method: "POST", body: { title: "x" } })).status).toBe(401);
    const readerCookie = await signIn("reader@example.com", "reader");
    expect((await request("/posts", { cookie: readerCookie })).status).toBe(403);
    expect(
      (await request("/posts", { headers: { authorization: "Bearer ap_madeUpKeyThatIsNotReal" } }))
        .status,
    ).toBe(401);
  });

  it("makes a draft with 201 and lists it with counts", async () => {
    const cookie = await signIn("owner@example.com", "owner");
    const made = await request("/posts", { cookie, method: "POST", body: { title: "First post" } });
    expect(made.status).toBe(201);
    const body = (await made.json()) as Record<string, unknown>;
    expect(body).toMatchObject({
      title: "First post",
      status: "draft",
      delivery: "none",
      createdBy: "person",
    });
    expect(Object.keys(body)).not.toContain("content");

    const list = await request("/posts?status=draft&q=first", { cookie });
    expect(list.status).toBe(200);
    const listed = (await list.json()) as {
      data: { id: string }[];
      nextCursor: null;
      counts: unknown;
    };
    expect(listed.data.map((post) => post.id)).toEqual([body.id]);
    expect(listed.nextCursor).toBeNull();
    expect(listed.counts).toEqual({ all: 1, draft: 1, scheduled: 0, published: 0 });
  });

  it("answers 200 with the first draft when an Idempotency-Key repeats", async () => {
    const cookie = await signIn("owner@example.com", "owner");
    const send = () =>
      request("/posts", {
        cookie,
        method: "POST",
        body: { title: "Once" },
        headers: { "idempotency-key": "abc-123" },
      });
    const first = await send();
    const second = await send();
    expect(first.status).toBe(201);
    expect(second.status).toBe(200);
    expect(((await second.json()) as { id: string }).id).toBe(
      ((await first.json()) as { id: string }).id,
    );
    expect(await db().select().from(posts)).toHaveLength(1);
  });

  it("answers bad input with the one error shape", async () => {
    const cookie = await signIn("owner@example.com", "owner");
    const cases: [string, unknown, string][] = [
      ["/posts", { title: "" }, "title"],
      ["/posts", { title: "ok", status: "published" }, ""],
      ["/posts", { title: "ok", content: "<p>x</p>" }, "content"],
      ["/posts", {}, "title"],
    ];
    for (const [path, body, field] of cases) {
      const response = await request(path, { cookie, method: "POST", body });
      expect(response.status).toBe(400);
      const { error } = (await response.json()) as {
        error: { code: string; field: string | null };
      };
      expect(error.code).toBe("invalid_input");
      if (field) expect(error.field).toBe(field);
    }
    expect(await db().select().from(posts)).toHaveLength(0);

    for (const query of ["?status=trash", "?limit=0", "?limit=500", "?cursor=nonsense"]) {
      expect((await request(`/posts${query}`, { cookie })).status).toBe(400);
    }
  });

  it("refuses a body that is not JSON", async () => {
    const cookie = await signIn("owner@example.com", "owner");
    const response = await createApp().request(
      `${BASE_URL}/api/v1/posts`,
      { method: "POST", headers: { cookie, "content-type": "text/plain" }, body: "title=x" },
      testEnv,
    );
    expect(response.status).toBe(400);
  });

  it("shows an author only their own posts", async () => {
    const authorCookie = await signIn("author@example.com", "author");
    const ownerCookie = await signIn("owner@example.com", "owner");
    await request("/posts", {
      cookie: ownerCookie,
      method: "POST",
      body: { title: "Owner's draft" },
    });
    await request("/posts", {
      cookie: authorCookie,
      method: "POST",
      body: { title: "Author's draft" },
    });
    const list = await request("/posts", { cookie: authorCookie });
    const { data } = (await list.json()) as { data: { title: string }[] };
    expect(data.map((post) => post.title)).toEqual(["Author's draft"]);
  });
});
