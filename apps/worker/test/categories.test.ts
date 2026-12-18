import { env } from "cloudflare:test";
import { createAuth } from "@altpress/auth";
import {
  type Actor,
  createAgentKey,
  createCategory,
  createDraft,
  deletePost,
  getPublishedPost,
  listPublishedPosts,
  listPublishedWithContent,
  publishPost,
  readContentVersion,
  updatePost,
} from "@altpress/core";
import { activityEntries, categories, createDb, eq, user } from "@altpress/db";
import { createTestOutbox } from "@altpress/email";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { rssXml } from "../src/reader";
import { resetDatabase } from "./migrate";

const BASE_URL = "http://localhost:8787";
const AUTH_SECRET = "made-up-test-secret-that-is-long-enough-123456";
const MASTER_KEY = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
const testEnv = { ...env, SITE_URL: BASE_URL, BETTER_AUTH_SECRET: AUTH_SECRET, MASTER_KEY };
const db = () => createDb(env.DB);
const owner: Actor = { type: "user", id: "usr_00000000000000000000000a", role: "owner" };

beforeEach(resetDatabase);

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

type Who = { cookie?: string; bearer?: string };

async function call(method: string, path: string, who: Who, body?: unknown) {
  const headers: Record<string, string> = {};
  if (who.cookie) headers.cookie = who.cookie;
  if (who.bearer) headers.authorization = `Bearer ${who.bearer}`;
  if (body !== undefined) headers["content-type"] = "application/json";
  return createApp().request(
    `${BASE_URL}/api/v1${path}`,
    { method, headers, body: body === undefined ? undefined : JSON.stringify(body) },
    testEnv,
  );
}

interface Category {
  id: string;
  name: string;
  slug: string;
}

interface PostBody {
  id: string;
  category: Category | null;
}

async function makeCategory(who: Who, name: string) {
  const res = await call("POST", "/categories", who, { name });
  expect(res.status).toBe(201);
  return (await res.json()) as Category;
}

async function newPost(who: Who, title = "Rent in March") {
  const res = await call("POST", "/posts", who, { title });
  expect(res.status).toBe(201);
  return (await res.json()) as PostBody;
}

describe("making categories", () => {
  it("makes a category and gives back the same one for the same address", async () => {
    const who = { cookie: await signIn("owner@example.com", "owner") };
    const a = await call("POST", "/categories", who, { name: "Home Loans" });
    const b = await call("POST", "/categories", who, { name: "home  loans" });
    expect([a.status, b.status]).toEqual([201, 200]);
    const first = (await a.json()) as Category;
    expect(((await b.json()) as Category).id).toBe(first.id);
    expect(first).toMatchObject({ name: "Home Loans", slug: "home-loans" });
    expect(first.id).toMatch(/^cat_[0-9A-Za-z]{24}$/);
    const created = await db()
      .select()
      .from(activityEntries)
      .where(eq(activityEntries.action, "category.created"));
    expect(created).toHaveLength(1);
    expect(created[0]?.targetId).toBe(first.id);
    for (const bad of [{}, { name: "" }, { name: "!!" }, { name: "x".repeat(41) }, { name: 5 }]) {
      expect((await call("POST", "/categories", who, bad)).status, JSON.stringify(bad)).toBe(400);
    }
    expect((await call("POST", "/categories", who, { name: "ok", extra: 1 })).status).toBe(400);
    expect(await db().select().from(categories)).toHaveLength(1);
  });

  it("lets only an Owner or an Editor make one", async () => {
    const ownerWho = { cookie: await signIn("owner@example.com", "owner") };
    const editor = { cookie: await signIn("editor@example.com", "editor") };
    const author = { cookie: await signIn("author@example.com", "author") };
    const reader = { cookie: await signIn("reader@example.com", "reader") };
    expect((await call("POST", "/categories", ownerWho, { name: "One" })).status).toBe(201);
    expect((await call("POST", "/categories", editor, { name: "Two" })).status).toBe(201);
    expect((await call("POST", "/categories", author, { name: "Three" })).status).toBe(403);
    expect((await call("POST", "/categories", reader, { name: "Four" })).status).toBe(403);
    expect((await call("POST", "/categories", {}, { name: "Five" })).status).toBe(401);
    // A key never makes a category, even with every writing scope.
    const key = await createAgentKey(db(), owner, {
      name: "Writer",
      scopes: ["drafts:write", "posts:read", "media:write"],
    });
    expect(
      (await call("POST", "/categories", { bearer: key.secret }, { name: "Six" })).status,
    ).toBe(403);
    expect(await db().select().from(categories)).toHaveLength(2);
  });

  it("lists categories to staff and to keys that can read posts, and to nobody else", async () => {
    const ownerWho = { cookie: await signIn("owner@example.com", "owner") };
    const author = { cookie: await signIn("author@example.com", "author") };
    const reader = { cookie: await signIn("reader@example.com", "reader") };
    await makeCategory(ownerWho, "Money");
    expect((await call("GET", "/categories", author)).status).toBe(200);
    expect((await call("GET", "/categories", reader)).status).toBe(403);
    expect((await call("GET", "/categories", {})).status).toBe(401);
    const readKey = await createAgentKey(db(), owner, { name: "R", scopes: ["posts:read"] });
    const writeKey = await createAgentKey(db(), owner, { name: "W", scopes: ["drafts:write"] });
    expect((await call("GET", "/categories", { bearer: readKey.secret })).status).toBe(200);
    expect((await call("GET", "/categories", { bearer: writeKey.secret })).status).toBe(403);
  });

  it("lists by name with the number of live posts, not drafts or deleted posts", async () => {
    const who = { cookie: await signIn("owner@example.com", "owner") };
    const rent = await makeCategory(who, "Rent");
    const money = await makeCategory(who, "Money");
    const live = await newPost(who, "Live");
    const draft = await newPost(who, "Draft");
    const gone = await newPost(who, "Gone");
    for (const [post, category] of [
      [live, rent],
      [draft, rent],
      [gone, rent],
    ] as const) {
      await call("PATCH", `/posts/${post.id}`, who, { categoryId: category.id });
    }
    await publishPost(db(), owner, live.id);
    await publishPost(db(), owner, gone.id);
    await deletePost(db(), owner, gone.id);
    const res = await call("GET", "/categories", who);
    const list = ((await res.json()) as { data: (Category & { postCount: number })[] }).data;
    expect(list.map((item) => [item.name, item.postCount])).toEqual([
      ["Money", 0],
      ["Rent", 1],
    ]);
    expect(money.id).toMatch(/^cat_/);
  });
});

describe("a category on a post", () => {
  it("puts a post in one category, moves it, and takes it out", async () => {
    const who = { cookie: await signIn("owner@example.com", "owner") };
    const money = await makeCategory(who, "Money");
    const rent = await makeCategory(who, "Rent");
    const post = await newPost(who);
    expect(post.category).toBeNull();

    const first = await call("PATCH", `/posts/${post.id}`, who, { categoryId: money.id });
    expect(first.status).toBe(200);
    expect(((await first.json()) as PostBody).category).toEqual(money);
    const moved = await call("PATCH", `/posts/${post.id}`, who, { categoryId: rent.id });
    expect(((await moved.json()) as PostBody).category).toEqual(rent);
    // An edit that does not mention it leaves it alone.
    const title = await call("PATCH", `/posts/${post.id}`, who, { title: "New title" });
    expect(((await title.json()) as PostBody).category).toEqual(rent);
    const read = await call("GET", `/posts/${post.id}`, who);
    expect(((await read.json()) as PostBody).category).toEqual(rent);
    const cleared = await call("PATCH", `/posts/${post.id}`, who, { categoryId: null });
    expect(((await cleared.json()) as PostBody).category).toBeNull();
    // The category stays, ready for the next post.
    expect(await db().select().from(categories)).toHaveLength(2);
  });

  it("refuses an ID that is not a category and changes nothing", async () => {
    const who = { cookie: await signIn("owner@example.com", "owner") };
    const money = await makeCategory(who, "Money");
    const post = await newPost(who);
    await call("PATCH", `/posts/${post.id}`, who, { categoryId: money.id });
    for (const bad of ["Money", "cat_short", `cat_${"a".repeat(24)}`, "", 5, ["x"]]) {
      const res = await call("PATCH", `/posts/${post.id}`, who, { categoryId: bad });
      expect(res.status, JSON.stringify(bad)).toBe(400);
    }
    const read = await call("GET", `/posts/${post.id}`, who);
    expect(((await read.json()) as PostBody).category).toEqual(money);
  });

  it("raises the content version when a live post changes category, and not for a draft", async () => {
    const who = { cookie: await signIn("owner@example.com", "owner") };
    const money = await makeCategory(who, "Money");
    const rent = await makeCategory(who, "Rent");
    const post = await newPost(who);
    const before = await readContentVersion(db());
    await call("PATCH", `/posts/${post.id}`, who, { categoryId: money.id });
    expect(await readContentVersion(db())).toBe(before);
    await publishPost(db(), owner, post.id);
    const live = await readContentVersion(db());
    await call("PATCH", `/posts/${post.id}`, who, { categoryId: rent.id });
    expect(await readContentVersion(db())).toBe(live + 1);
  });

  it("lets an author pick a category for their own draft but not for another person's post", async () => {
    const ownerWho = { cookie: await signIn("owner@example.com", "owner") };
    const author = { cookie: await signIn("author@example.com", "author") };
    const money = await makeCategory(ownerWho, "Money");
    const theirs = await newPost(ownerWho, "Theirs");
    expect(
      (await call("PATCH", `/posts/${theirs.id}`, author, { categoryId: money.id })).status,
    ).toBe(404);
    const mine = await newPost(author, "Mine");
    const res = await call("PATCH", `/posts/${mine.id}`, author, { categoryId: money.id });
    expect(res.status).toBe(200);
    expect(((await res.json()) as PostBody).category).toEqual(money);
  });

  it("lets a key with drafts:write pick a category for the drafts it made, and nobody else's", async () => {
    const ownerWho = { cookie: await signIn("owner@example.com", "owner") };
    const money = await makeCategory(ownerWho, "Money");
    const key = await createAgentKey(db(), owner, {
      name: "Writer",
      scopes: ["drafts:write", "posts:read"],
    });
    const who = { bearer: key.secret };
    const made = await newPost(who, "From an agent");
    expect((await call("PATCH", `/posts/${made.id}`, who, { categoryId: money.id })).status).toBe(
      200,
    );
    const human = await newPost(ownerWho, "From a person");
    expect((await call("PATCH", `/posts/${human.id}`, who, { categoryId: money.id })).status).toBe(
      403,
    );
    const readOnly = await createAgentKey(db(), owner, { name: "R", scopes: ["posts:read"] });
    expect(
      (await call("PATCH", `/posts/${made.id}`, { bearer: readOnly.secret }, { categoryId: null }))
        .status,
    ).toBe(403);
  });

  it("writes the change in the activity log as a field of the post", async () => {
    const who = { cookie: await signIn("owner@example.com", "owner") };
    const money = await makeCategory(who, "Money");
    const post = await newPost(who);
    await call("PATCH", `/posts/${post.id}`, who, { categoryId: money.id });
    const rows = await db()
      .select()
      .from(activityEntries)
      .where(eq(activityEntries.action, "post.updated"));
    expect(rows).toHaveLength(1);
    expect(rows[0]?.targetId).toBe(post.id);
    expect(JSON.stringify(rows[0]?.details)).toContain("category");
  });
});

describe("categories on the reader site", () => {
  async function live(title: string, categoryId: string | null) {
    const { post } = await createDraft(db(), owner, { title });
    if (categoryId) await updatePost(db(), owner, post.id, { categoryId });
    await publishPost(db(), owner, post.id);
    return post;
  }

  async function category(name: string) {
    return (await createCategory(db(), owner, name)).category;
  }

  it("lists live posts by category, and shows only the name and address", async () => {
    const money = await category("Money");
    const other = await category("Other");
    await live("A", money.id);
    await live("B", money.id);
    await live("C", other.id);
    await live("D", null);
    const draft = await createDraft(db(), owner, { title: "Draft" });
    await updatePost(db(), owner, draft.post.id, { categoryId: money.id });
    const { items } = await listPublishedPosts(db(), { category: "money" });
    expect(items.map((item) => item.title).sort()).toEqual(["A", "B"]);
    expect(items[0]?.category).toEqual({ name: "Money", slug: "money" });
    expect(Object.keys(items[0]?.category ?? {}).sort()).toEqual(["name", "slug"]);
    const one = await getPublishedPost(db(), items[0]?.slug ?? "");
    expect(one?.category).toEqual({ name: "Money", slug: "money" });
    const plain = (await listPublishedPosts(db())).items.find((item) => item.title === "D");
    expect(plain?.category).toBeNull();
  });

  it("shows nothing for a category that only a draft, a deleted post or nobody has", async () => {
    const secret = await category("Secret");
    const hidden = await category("Hidden");
    const draft = await createDraft(db(), owner, { title: "Secret draft" });
    await updatePost(db(), owner, draft.post.id, { categoryId: secret.id });
    const gone = await live("Gone", hidden.id);
    await deletePost(db(), owner, gone.id);
    for (const slug of ["secret", "hidden", "nobody", "", "x".repeat(500)]) {
      expect((await listPublishedPosts(db(), { category: slug })).items, slug).toEqual([]);
    }
  });

  it("puts the category in the feed before the tags, with the name made safe", async () => {
    const odd = await category("R&D <b>");
    await live("Filed", odd.id);
    const xml = rssXml(
      { siteName: "Site" },
      { tagline: "" },
      await listPublishedWithContent(db()),
      "https://press.example.com",
    );
    expect(xml).toContain("<category>R&amp;D &lt;b&gt;</category>");
    expect(xml).not.toContain("<b>");
  });
});
