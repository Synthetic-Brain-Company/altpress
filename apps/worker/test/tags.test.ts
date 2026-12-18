import { env } from "cloudflare:test";
import { createAuth } from "@altpress/auth";
import {
  type Actor,
  createAgentKey,
  createDraft,
  deletePost,
  getPublishedPost,
  listPublishedPosts,
  listPublishedWithContent,
  publishPost,
  readContentVersion,
} from "@altpress/core";
import { activityEntries, createDb, eq, posts, postTags, tags, user } from "@altpress/db";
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

interface Tag {
  id: string;
  name: string;
  slug: string;
}
const names = (post: { tags: Tag[] }) => post.tags.map((tag) => tag.name);

async function newPost(who: Who, tagNames?: string[], title = "Rent in March") {
  const res = await call("POST", "/posts", who, { title, tags: tagNames });
  expect(res.status).toBe(201);
  return (await res.json()) as { id: string; tags: Tag[] };
}

describe("tags on a post", () => {
  it("saves tags in the order given, on a new draft and on an edit", async () => {
    const who = { cookie: await signIn("owner@example.com", "owner") };
    const post = await newPost(who, ["Money", "Home loans"]);
    expect(names(post)).toEqual(["Money", "Home loans"]);
    expect(post.tags[1]?.slug).toBe("home-loans");

    const edit = await call("PATCH", `/posts/${post.id}`, who, { tags: ["Home loans", "Rent"] });
    expect(edit.status).toBe(200);
    expect(names((await edit.json()) as { tags: Tag[] })).toEqual(["Home loans", "Rent"]);

    const read = await call("GET", `/posts/${post.id}`, who);
    expect(names((await read.json()) as { tags: Tag[] })).toEqual(["Home loans", "Rent"]);
  });

  it("leaves the tags alone when an edit does not mention them, and clears them with an empty list", async () => {
    const who = { cookie: await signIn("owner@example.com", "owner") };
    const post = await newPost(who, ["Money"]);
    const title = await call("PATCH", `/posts/${post.id}`, who, { title: "New title" });
    expect(names((await title.json()) as { tags: Tag[] })).toEqual(["Money"]);
    const cleared = await call("PATCH", `/posts/${post.id}`, who, { tags: [] });
    expect(names((await cleared.json()) as { tags: Tag[] })).toEqual([]);
    // The tag itself stays, ready for the next post.
    expect(await db().select().from(tags)).toHaveLength(1);
  });

  it("allows 5 tags and refuses 6, on a new draft and on an edit, and changes nothing", async () => {
    const who = { cookie: await signIn("owner@example.com", "owner") };
    const five = ["a1", "b2", "c3", "d4", "e5"];
    const post = await newPost(who, five);
    expect(post.tags).toHaveLength(5);

    const six = await call("PATCH", `/posts/${post.id}`, who, { tags: [...five, "f6"] });
    expect(six.status).toBe(400);
    expect(await six.json()).toMatchObject({ error: { code: "invalid_input", field: "tags" } });
    const afterSix = await call("GET", `/posts/${post.id}`, who);
    expect(names((await afterSix.json()) as { tags: Tag[] })).toEqual(five);
    // The refused 6th tag was not made.
    expect((await db().select().from(tags)).map((row) => row.name)).not.toContain("f6");

    const created = await call("POST", "/posts", who, { title: "Six", tags: [...five, "f6"] });
    expect(created.status).toBe(400);
    expect(await db().select().from(posts)).toHaveLength(1);
  });

  it("counts two names with the same address once", async () => {
    const who = { cookie: await signIn("owner@example.com", "owner") };
    const post = await newPost(who, [
      "Rent",
      "rent",
      "  RENT  ",
      "r-e-n-t",
      "Home  Loans",
      "home loans",
    ]);
    expect(names(post)).toEqual(["Rent", "r-e-n-t", "Home Loans"]);
  });

  it("refuses bad tag names", async () => {
    const who = { cookie: await signIn("owner@example.com", "owner") };
    const post = await newPost(who);
    for (const bad of [
      [""],
      ["   "],
      ["!!!"],
      ["x".repeat(41)],
      ["bad\u0007name"],
      [42],
      [null],
      "Money",
    ]) {
      const res = await call("PATCH", `/posts/${post.id}`, who, { tags: bad });
      expect(res.status, JSON.stringify(bad)).toBe(400);
    }
    expect((await call("PATCH", `/posts/${post.id}`, who, { tags: ["x".repeat(40)] })).status).toBe(
      200,
    );
    expect(await db().select().from(postTags)).toHaveLength(1);
  });

  it("takes names in any script", async () => {
    const who = { cookie: await signIn("owner@example.com", "owner") };
    const post = await newPost(who, ["भारत", "Café"]);
    expect(post.tags.map((tag) => tag.slug)).toEqual(["भारत", "café"]);
  });

  it("reuses a tag that is there, and writes one activity entry per new tag", async () => {
    const who = { cookie: await signIn("owner@example.com", "owner") };
    const first = await newPost(who, ["Money"], "One");
    const second = await newPost(who, ["money", "Rent"], "Two");
    expect(second.tags[0]?.id).toBe(first.tags[0]?.id);
    expect(second.tags[0]?.name).toBe("Money");
    expect(await db().select().from(tags)).toHaveLength(2);
    const made = (await db().select().from(activityEntries)).filter(
      (entry) => entry.action === "tag.created",
    );
    expect(made).toHaveLength(2);
    expect(made[0]?.details).toBe("{}");
  });

  it("gives back the first draft, with its tags, for a retry with the same Idempotency-Key", async () => {
    const cookie = await signIn("owner@example.com", "owner");
    const send = () =>
      createApp().request(
        `${BASE_URL}/api/v1/posts`,
        {
          method: "POST",
          headers: { cookie, "content-type": "application/json", "idempotency-key": "k-1" },
          body: JSON.stringify({ title: "Once", tags: ["Money"] }),
        },
        testEnv,
      );
    const a = await send();
    const b = await send();
    expect([a.status, b.status]).toEqual([201, 200]);
    expect(names((await b.json()) as { tags: Tag[] })).toEqual(["Money"]);
    expect(await db().select().from(postTags)).toHaveLength(1);
  });

  it("raises the content version when a live post gets new tags, and not for a draft", async () => {
    const who = { cookie: await signIn("owner@example.com", "owner") };
    const post = await newPost(who, ["Money"]);
    const before = await readContentVersion(db());
    await call("PATCH", `/posts/${post.id}`, who, { tags: ["Rent"] });
    expect(await readContentVersion(db())).toBe(before);
    await publishPost(db(), owner, post.id);
    const live = await readContentVersion(db());
    await call("PATCH", `/posts/${post.id}`, who, { tags: ["Money"] });
    expect(await readContentVersion(db())).toBe(live + 1);
  });

  it("removes the links when a post is removed from the table", async () => {
    const who = { cookie: await signIn("owner@example.com", "owner") };
    const post = await newPost(who, ["Money"]);
    await db().delete(posts).where(eq(posts.id, post.id));
    expect(await db().select().from(postTags)).toHaveLength(0);
    expect(await db().select().from(tags)).toHaveLength(1);
  });
});

describe("who may tag", () => {
  it("lets an author tag their own draft but not another person's post", async () => {
    const ownerWho = { cookie: await signIn("owner@example.com", "owner") };
    const author = { cookie: await signIn("author@example.com", "author") };
    const theirs = await newPost(ownerWho, ["Money"]);
    expect((await call("PATCH", `/posts/${theirs.id}`, author, { tags: ["Rent"] })).status).toBe(
      404,
    );
    const mine = await newPost(author, ["Rent"], "Mine");
    expect(names(mine)).toEqual(["Rent"]);
    expect((await call("PATCH", `/posts/${mine.id}`, author, { tags: ["Money"] })).status).toBe(
      200,
    );
  });

  it("lets a key with drafts:write tag the drafts it made, and nobody else's", async () => {
    const ownerWho = { cookie: await signIn("owner@example.com", "owner") };
    const key = await createAgentKey(db(), owner, {
      name: "Writer",
      scopes: ["drafts:write", "posts:read"],
    });
    const who = { bearer: key.secret };
    const made = await newPost(who, ["Agent tag"], "From an agent");
    expect(names(made)).toEqual(["Agent tag"]);
    expect((await call("PATCH", `/posts/${made.id}`, who, { tags: ["Money"] })).status).toBe(200);
    const human = await newPost(ownerWho, [], "From a person");
    expect((await call("PATCH", `/posts/${human.id}`, who, { tags: ["Money"] })).status).toBe(403);
    expect((await call("PATCH", `/posts/${human.id}`, ownerWho, {})).status).toBe(400);
  });

  it("refuses a key that has no drafts:write when it sends tags", async () => {
    const key = await createAgentKey(db(), owner, { name: "Reader", scopes: ["posts:read"] });
    const res = await call("POST", "/posts", { bearer: key.secret }, { title: "x", tags: ["a"] });
    expect(res.status).toBe(403);
    expect(await db().select().from(tags)).toHaveLength(0);
  });
});

describe("the tag list and the tag filter", () => {
  it("filters the post list by tag address, and shows tags on every row", async () => {
    const who = { cookie: await signIn("owner@example.com", "owner") };
    await newPost(who, ["Money", "Rent"], "A");
    await newPost(who, ["Rent"], "B");
    await newPost(who, [], "C");
    const res = await call("GET", "/posts?tag=rent", who);
    const body = (await res.json()) as {
      data: { title: string; tags: Tag[] }[];
      counts: { all: number };
    };
    expect(body.data.map((post) => post.title).sort()).toEqual(["A", "B"]);
    expect(body.data.find((post) => post.title === "A")?.tags.map((tag) => tag.name)).toEqual([
      "Money",
      "Rent",
    ]);
    // The counts at the top do not change with the filter.
    expect(body.counts.all).toBe(3);
    const none = await call("GET", "/posts?tag=nothing-here", who);
    expect(((await none.json()) as { data: unknown[] }).data).toEqual([]);
    const all = await call("GET", "/posts", who);
    const rows = ((await all.json()) as { data: { title: string; tags: Tag[] }[] }).data;
    expect(rows.find((post) => post.title === "C")?.tags).toEqual([]);
    expect((await call("GET", `/posts?tag=${"x".repeat(300)}`, who)).status).toBe(400);
  });

  it("filters and pages together without gaps", async () => {
    const who = { cookie: await signIn("owner@example.com", "owner") };
    for (let i = 1; i <= 3; i++) await newPost(who, ["Rent"], `Post ${i}`);
    await newPost(who, ["Other"], "Other");
    const first = (await (await call("GET", "/posts?tag=rent&limit=2", who)).json()) as {
      data: unknown[];
      nextCursor: string;
    };
    expect(first.data).toHaveLength(2);
    const second = (await (
      await call("GET", `/posts?tag=rent&limit=2&cursor=${first.nextCursor}`, who)
    ).json()) as { data: unknown[]; nextCursor: string | null };
    expect(second.data).toHaveLength(1);
    expect(second.nextCursor).toBeNull();
  });

  it("lists tags by name with the number of live posts, not drafts or deleted posts", async () => {
    const who = { cookie: await signIn("owner@example.com", "owner") };
    const live = await newPost(who, ["Rent", "Money"], "Live");
    await newPost(who, ["Rent"], "Draft");
    const gone = await newPost(who, ["Rent", "Old"], "Gone");
    await publishPost(db(), owner, live.id);
    await publishPost(db(), owner, gone.id);
    await deletePost(db(), owner, gone.id);
    const res = await call("GET", "/tags", who);
    expect(res.status).toBe(200);
    const list = ((await res.json()) as { data: (Tag & { postCount: number })[] }).data;
    expect(list.map((tag) => [tag.name, tag.postCount])).toEqual([
      ["Money", 1],
      ["Old", 0],
      ["Rent", 1],
    ]);
  });

  it("makes a tag with POST /tags and gives back the same one for the same address", async () => {
    const who = { cookie: await signIn("owner@example.com", "owner") };
    const a = await call("POST", "/tags", who, { name: "Home Loans" });
    const b = await call("POST", "/tags", who, { name: "home  loans" });
    expect([a.status, b.status]).toEqual([201, 200]);
    const first = (await a.json()) as Tag;
    expect(((await b.json()) as Tag).id).toBe(first.id);
    expect(first).toMatchObject({ name: "Home Loans", slug: "home-loans" });
    expect(first.id).toMatch(/^tag_[0-9A-Za-z]{24}$/);
    for (const bad of [{}, { name: "" }, { name: "!!" }, { name: "x".repeat(41) }, { name: 5 }]) {
      expect((await call("POST", "/tags", who, bad)).status, JSON.stringify(bad)).toBe(400);
    }
    expect((await call("POST", "/tags", who, { name: "ok", extra: 1 })).status).toBe(400);
  });

  it("is open to staff and to the right keys, and to nobody else", async () => {
    const ownerWho = { cookie: await signIn("owner@example.com", "owner") };
    const editor = { cookie: await signIn("editor@example.com", "editor") };
    const author = { cookie: await signIn("author@example.com", "author") };
    const reader = { cookie: await signIn("reader@example.com", "reader") };
    for (const who of [ownerWho, editor, author]) {
      expect((await call("GET", "/tags", who)).status).toBe(200);
      expect(
        (await call("POST", "/tags", who, { name: `t${Math.random()}`.slice(0, 10) })).status,
      ).toBe(201);
    }
    expect((await call("GET", "/tags", reader)).status).toBe(403);
    expect((await call("POST", "/tags", reader, { name: "x" })).status).toBe(403);
    expect((await call("GET", "/tags", {})).status).toBe(401);
    expect((await call("POST", "/tags", {}, { name: "x" })).status).toBe(401);

    const readKey = await createAgentKey(db(), owner, { name: "R", scopes: ["posts:read"] });
    const writeKey = await createAgentKey(db(), owner, { name: "W", scopes: ["drafts:write"] });
    expect((await call("GET", "/tags", { bearer: readKey.secret })).status).toBe(200);
    expect((await call("POST", "/tags", { bearer: readKey.secret }, { name: "x" })).status).toBe(
      403,
    );
    expect(
      (await call("POST", "/tags", { bearer: writeKey.secret }, { name: "from key" })).status,
    ).toBe(201);
    expect((await call("GET", "/tags", { bearer: writeKey.secret })).status).toBe(403);
  });
});

describe("tags on the reader site", () => {
  async function live(title: string, tagNames: string[]) {
    const { post } = await createDraft(db(), owner, { title, tags: tagNames });
    await publishPost(db(), owner, post.id);
    return post;
  }

  it("lists live posts by tag, and shows only name and address of each tag", async () => {
    await live("A", ["Money", "Rent"]);
    await live("B", ["Rent"]);
    await live("C", ["Other"]);
    await createDraft(db(), owner, { title: "Draft", tags: ["Rent"] });
    const { items } = await listPublishedPosts(db(), { tag: "rent" });
    expect(items.map((item) => item.title).sort()).toEqual(["A", "B"]);
    expect(items.find((item) => item.title === "A")?.tags).toEqual([
      { name: "Money", slug: "money" },
      { name: "Rent", slug: "rent" },
    ]);
    expect((await getPublishedPost(db(), items[0]?.slug ?? ""))?.tags.length).toBeGreaterThan(0);
    const rss = await listPublishedWithContent(db());
    expect(rss.find((post) => post.title === "A")?.tags).toHaveLength(2);
  });

  it("shows nothing for a tag that only a draft, a deleted post or nobody has", async () => {
    await createDraft(db(), owner, { title: "Secret draft", tags: ["Secret"] });
    const gone = await live("Gone", ["Hidden"]);
    await deletePost(db(), owner, gone.id);
    for (const tag of ["secret", "hidden", "nobody", "", "x".repeat(500)]) {
      expect((await listPublishedPosts(db(), { tag })).items, tag).toEqual([]);
    }
  });

  it("puts each tag in the feed as a category, with the name made safe", async () => {
    await live("Tagged", ["Money", "R&D <b>"]);
    const xml = rssXml(
      { siteName: "Site" },
      { tagline: "" },
      await listPublishedWithContent(db()),
      "https://press.example.com",
    );
    expect(xml).toContain("<category>Money</category>");
    expect(xml).toContain("<category>R&amp;D &lt;b&gt;</category>");
    expect(xml).not.toContain("<b>");
  });
});
