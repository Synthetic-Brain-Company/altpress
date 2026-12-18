import { env } from "cloudflare:test";
import { createAuth } from "@altpress/auth";
import {
  type Actor,
  createAgentKey,
  createDraft,
  deletePost,
  getPublishedPost,
  publishPost,
  readContentVersion,
  unpublishPost,
  updatePost,
} from "@altpress/core";
import { activityEntries, createDb, eq, posts, user } from "@altpress/db";
import { createTestOutbox } from "@altpress/email";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app";
import { postHead } from "../src/reader";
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
  return { cookie };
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

interface Detail {
  id: string;
  slug: string;
  seoTitle: string;
  seoDescription: string;
}

async function newPost(who: Who, title = "A post") {
  const res = await call("POST", "/posts", who, { title });
  expect(res.status).toBe(201);
  return (await res.json()) as Detail;
}

describe("the search title and description", () => {
  it("start empty, are saved trimmed, shown on read and list, and cleared with an empty text", async () => {
    const who = await signIn("owner@example.com", "owner");
    const post = await newPost(who);
    expect([post.seoTitle, post.seoDescription]).toEqual(["", ""]);
    const set = await call("PATCH", `/posts/${post.id}`, who, {
      seoTitle: "  Rent in March: what changed  ",
      seoDescription: "A short summary for search.",
    });
    expect(set.status).toBe(200);
    expect(await set.json()).toMatchObject({
      seoTitle: "Rent in March: what changed",
      seoDescription: "A short summary for search.",
    });
    const read = (await (await call("GET", `/posts/${post.id}`, who)).json()) as Detail;
    expect(read.seoTitle).toBe("Rent in March: what changed");
    const list = (await (await call("GET", "/posts", who)).json()) as { data: Detail[] };
    expect(list.data[0]?.seoDescription).toBe("A short summary for search.");
    const cleared = await call("PATCH", `/posts/${post.id}`, who, { seoTitle: "" });
    expect(await cleared.json()).toMatchObject({
      seoTitle: "",
      seoDescription: "A short summary for search.",
    });
  });

  it("refuse text that is too long, not text, or has control characters", async () => {
    const who = await signIn("owner@example.com", "owner");
    const post = await newPost(who);
    expect(
      (await call("PATCH", `/posts/${post.id}`, who, { seoTitle: "x".repeat(120) })).status,
    ).toBe(200);
    for (const [field, bad] of [
      ["seoTitle", "x".repeat(121)],
      ["seoDescription", "x".repeat(321)],
      ["seoTitle", "bad\u0007"],
      ["seoDescription", 5],
    ] as const) {
      const res = await call("PATCH", `/posts/${post.id}`, who, { [field]: bad });
      expect(res.status, field).toBe(400);
    }
    expect(
      (await call("PATCH", `/posts/${post.id}`, who, { seoDescription: "y".repeat(320) })).status,
    ).toBe(200);
  });

  it("raise the content version for a live post and not for a draft", async () => {
    const who = await signIn("owner@example.com", "owner");
    const post = await newPost(who);
    const before = await readContentVersion(db());
    await call("PATCH", `/posts/${post.id}`, who, { seoTitle: "Draft title" });
    expect(await readContentVersion(db())).toBe(before);
    await publishPost(db(), owner, post.id);
    const live = await readContentVersion(db());
    await call("PATCH", `/posts/${post.id}`, who, { seoTitle: "Live title" });
    expect(await readContentVersion(db())).toBe(live + 1);
    const page = await getPublishedPost(db(), post.slug);
    expect(page?.seoTitle).toBe("Live title");
  });
});

describe("the address", () => {
  it("can change while the post is a draft, and the activity entry names the field", async () => {
    const who = await signIn("owner@example.com", "owner");
    const post = await newPost(who, "Old title");
    expect(post.slug).toBe("old-title");
    const res = await call("PATCH", `/posts/${post.id}`, who, { slug: "new-address-2" });
    expect(res.status).toBe(200);
    expect(((await res.json()) as Detail).slug).toBe("new-address-2");
    const entries = (await db().select().from(activityEntries)).filter(
      (e) => e.action === "post.updated",
    );
    expect(entries.at(-1)?.details).toContain('"slug"');
    // The same address again is fine and changes nothing.
    expect((await call("PATCH", `/posts/${post.id}`, who, { slug: "new-address-2" })).status).toBe(
      200,
    );
  });

  it("must be lower case letters, numbers and single dashes, and not one the site uses", async () => {
    const who = await signIn("owner@example.com", "owner");
    const post = await newPost(who);
    for (const bad of [
      "",
      " ",
      "Mine",
      "has space",
      "a--b",
      "-a",
      "a-",
      "café",
      "a/b",
      "x".repeat(61),
      "admin",
      "media",
      "api",
      "rss",
      "sitemap",
      "llms",
      5,
    ]) {
      const res = await call("PATCH", `/posts/${post.id}`, who, { slug: bad });
      expect(res.status, JSON.stringify(bad)).toBe(400);
      expect(await res.json()).toMatchObject({ error: { field: "slug" } });
    }
    expect((await call("PATCH", `/posts/${post.id}`, who, { slug: "x".repeat(60) })).status).toBe(
      200,
    );
    // An address with trailing spaces from a form is trimmed, not refused.
    expect((await call("PATCH", `/posts/${post.id}`, who, { slug: "  ok-one " })).status).toBe(200);
  });

  it("cannot be one that another post has, even a deleted post", async () => {
    const who = await signIn("owner@example.com", "owner");
    const first = await newPost(who, "First");
    const second = await newPost(who, "Second");
    const taken = await call("PATCH", `/posts/${second.id}`, who, { slug: first.slug });
    expect(taken.status).toBe(409);
    expect(await taken.json()).toMatchObject({ error: { code: "conflict", field: "slug" } });
    await deletePost(db(), owner, first.id);
    expect((await call("PATCH", `/posts/${second.id}`, who, { slug: first.slug })).status).toBe(
      409,
    );
    expect(((await (await call("GET", `/posts/${second.id}`, who)).json()) as Detail).slug).toBe(
      "second",
    );
  });

  it("is kept when two posts ask for it at the same moment", async () => {
    const first = (await createDraft(db(), owner, { title: "First" })).post;
    const second = (await createDraft(db(), owner, { title: "Second" })).post;
    const d = db();
    const real = d.batch.bind(d);
    vi.spyOn(d, "batch").mockImplementation(((...args: Parameters<typeof real>) => {
      // The other post takes the address after our check and before our save.
      return d
        .update(posts)
        .set({ slug: "contested" })
        .where(eq(posts.id, first.id))
        .then(() => real(...args));
    }) as typeof real);
    await expect(updatePost(d, owner, second.id, { slug: "contested" })).rejects.toMatchObject({
      code: "conflict",
      field: "slug",
    });
  });

  it("cannot change while the post is live, but can after it is taken down, and while scheduled", async () => {
    const who = await signIn("owner@example.com", "owner");
    const post = await newPost(who, "Live one");
    await publishPost(db(), owner, post.id);
    const refused = await call("PATCH", `/posts/${post.id}`, who, { slug: "other" });
    expect(refused.status).toBe(409);
    expect(await refused.json()).toMatchObject({ error: { code: "conflict", field: "slug" } });
    // The same address is not a change.
    expect((await call("PATCH", `/posts/${post.id}`, who, { slug: "live-one" })).status).toBe(200);
    // Nothing else was changed by the refused request.
    expect(((await (await call("GET", `/posts/${post.id}`, who)).json()) as Detail).slug).toBe(
      "live-one",
    );
    await unpublishPost(db(), owner, post.id);
    expect((await call("PATCH", `/posts/${post.id}`, who, { slug: "renamed" })).status).toBe(200);
    await publishPost(db(), owner, post.id);
    expect((await getPublishedPost(db(), "renamed"))?.title).toBe("Live one");
    expect(await getPublishedPost(db(), "live-one")).toBeNull();
  });

  it("follows the usual rules for who may edit", async () => {
    const ownerWho = await signIn("owner@example.com", "owner");
    const author = await signIn("author@example.com", "author");
    const key = await createAgentKey(db(), owner, { name: "W", scopes: ["drafts:write"] });
    const mine = await newPost(author, "Mine");
    expect(
      (await call("PATCH", `/posts/${mine.id}`, author, { slug: "my-own", seoTitle: "T" })).status,
    ).toBe(200);
    const theirs = await newPost(ownerWho, "Theirs");
    expect((await call("PATCH", `/posts/${theirs.id}`, author, { slug: "grab" })).status).toBe(404);
    expect(
      (await call("PATCH", `/posts/${theirs.id}`, { bearer: key.secret }, { seoTitle: "x" }))
        .status,
    ).toBe(403);
    const made = await newPost({ bearer: key.secret }, "By key");
    expect(
      (
        await call(
          "PATCH",
          `/posts/${made.id}`,
          { bearer: key.secret },
          { slug: "by-key-2", seoDescription: "d" },
        )
      ).status,
    ).toBe(200);
  });
});

describe("the head of a post page", () => {
  const post = {
    id: "pst_a",
    title: "Rent in March",
    subtitle: "A subtitle",
    slug: "rent",
    seoTitle: "",
    seoDescription: "",
    tags: [],
    cover: null,
    category: null,
    author: null,
    publishedAt: new Date("2026-12-01T00:00:00Z"),
    content: {
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "The first words of the post." }] },
      ],
    },
  };

  it("uses the writer's title and description first", () => {
    const head = postHead(
      { ...post, seoTitle: "Search title", seoDescription: "Search words" },
      "Site",
      "https://press.example.com",
    );
    expect(head.title).toBe("Search title | Site");
    expect(head.description).toBe("Search words");
  });

  it("falls back to the post title, the start of the text, then the subtitle", () => {
    const head = postHead(post, "Site", "https://press.example.com");
    expect(head.title).toBe("Rent in March | Site");
    expect(head.description).toContain("The first words");
    const empty = postHead({ ...post, content: { type: "doc", content: [] } }, "Site", "");
    expect(empty.description).toBe("A subtitle");
    expect(
      postHead({ ...post, subtitle: "", content: { type: "doc", content: [] } }, "Site", "")
        .description,
    ).toBeUndefined();
  });

  it("shares the cover as a full address, only when the site's address is known", () => {
    const cover = { url: "/media/med_aaaaaaaaaaaaaaaaaaaaaaaa", width: 800, height: 400 };
    expect(postHead({ ...post, cover }, "Site", "https://press.example.com").image).toEqual({
      url: "https://press.example.com/media/med_aaaaaaaaaaaaaaaaaaaaaaaa",
      width: 800,
      height: 400,
    });
    expect(postHead({ ...post, cover }, "Site", "").image).toBeUndefined();
    expect(postHead(post, "Site", "https://press.example.com").image).toBeUndefined();
  });
});
