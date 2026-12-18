import { env } from "cloudflare:test";
import {
  type Actor,
  createDraft,
  deletePost,
  getPublishedPost,
  listPublishedPosts,
  publishPost,
  unpublishPost,
} from "@altpress/core";
import { createDb, eq, posts } from "@altpress/db";
import { beforeEach, describe, expect, it } from "vitest";
import { llmsText, postMarkdown, READER_HEADERS, siteOrigin } from "../src/reader";
import { resetDatabase } from "./migrate";

const db = () => createDb(env.DB);
const owner: Actor = { type: "user", id: "usr_00000000000000000000000a", role: "owner" };

async function live(title: string, content?: unknown, at?: Date) {
  const { post } = await createDraft(db(), owner, { title, content });
  await publishPost(db(), owner, post.id);
  if (at) await db().update(posts).set({ publishedAt: at }).where(eq(posts.id, post.id));
  return post;
}

beforeEach(resetDatabase);

describe("the posts a reader may see", () => {
  it("lists only live posts, newest first, and nothing else", async () => {
    const old = await live("Old", undefined, new Date("2026-01-01T00:00:00Z"));
    const recent = await live("Recent", undefined, new Date("2026-06-01T00:00:00Z"));
    await createDraft(db(), owner, { title: "A draft" });
    const taken = await live("Taken down");
    await unpublishPost(db(), owner, taken.id);
    const removed = await live("Deleted");
    await deletePost(db(), owner, removed.id);
    const scheduled = (await createDraft(db(), owner, { title: "Scheduled" })).post;
    await db().update(posts).set({ status: "scheduled" }).where(eq(posts.id, scheduled.id));

    const { items } = await listPublishedPosts(db());
    expect(items.map((item) => item.title)).toEqual(["Recent", "Old"]);
    expect(items.map((item) => item.id)).toEqual([recent.id, old.id]);
  });

  it("gives only what a reader may see", async () => {
    await live("Hello");
    const [item] = (await listPublishedPosts(db())).items;
    expect(Object.keys(item ?? {}).sort()).toEqual([
      "id",
      "publishedAt",
      "slug",
      "subtitle",
      "title",
    ]);
    const full = await getPublishedPost(db(), "hello");
    expect(Object.keys(full ?? {}).sort()).toEqual([
      "content",
      "id",
      "publishedAt",
      "slug",
      "subtitle",
      "title",
    ]);
  });

  it("pages with a cursor and refuses a made-up one", async () => {
    for (let i = 1; i <= 3; i++) await live(`Post ${i}`, undefined, new Date(Date.UTC(2026, i, 1)));
    const first = await listPublishedPosts(db(), { limit: 2 });
    expect(first.items.map((item) => item.title)).toEqual(["Post 3", "Post 2"]);
    expect(first.nextCursor).not.toBeNull();
    const second = await listPublishedPosts(db(), { limit: 2, cursor: first.nextCursor ?? "" });
    expect(second.items.map((item) => item.title)).toEqual(["Post 1"]);
    expect(second.nextCursor).toBeNull();
    await expect(listPublishedPosts(db(), { cursor: "nonsense" })).rejects.toMatchObject({
      code: "invalid_input",
    });
  });

  it("finds a live post by its slug and nothing else", async () => {
    const post = await live("Find me");
    expect((await getPublishedPost(db(), "find-me"))?.id).toBe(post.id);
    expect(await getPublishedPost(db(), "nothing-here")).toBeNull();
    expect(await getPublishedPost(db(), "")).toBeNull();
    expect(await getPublishedPost(db(), "x".repeat(500))).toBeNull();

    const draft = (await createDraft(db(), owner, { title: "Secret" })).post;
    expect(await getPublishedPost(db(), draft.slug)).toBeNull();
    await unpublishPost(db(), owner, post.id);
    expect(await getPublishedPost(db(), "find-me")).toBeNull();
    await publishPost(db(), owner, post.id);
    await deletePost(db(), owner, post.id);
    expect(await getPublishedPost(db(), "find-me")).toBeNull();
  });

  it("never gives a post the slug of a Worker address", async () => {
    for (const title of ["Admin", "API", "auth", "MCP", "Webhooks", "llms"]) {
      const { post } = await createDraft(db(), owner, { title });
      expect(post.slug, title).not.toBe(title.toLowerCase());
      expect(post.slug).toMatch(/^[a-z]+-2$/);
    }
  });
});

describe("what the reader site sends", () => {
  it("forbids scripts and caching on every page", () => {
    expect(READER_HEADERS["content-security-policy"]).toContain("default-src 'none'");
    expect(READER_HEADERS["content-security-policy"]).not.toMatch(/script-src/);
    expect(READER_HEADERS["content-security-policy"]).toContain("frame-ancestors 'none'");
    expect(READER_HEADERS["x-content-type-options"]).toBe("nosniff");
    expect(READER_HEADERS["cache-control"]).toBe("no-store");
  });

  it("takes the site's own address from SITE_URL only", () => {
    expect(siteOrigin("https://example.com/some/path")).toBe("https://example.com");
    expect(siteOrigin("not a web address")).toBe("");
    expect(siteOrigin(undefined)).toBe("");
  });

  it("writes a post as Markdown with the words kept as words", async () => {
    const post = await live("A *title*", {
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "<b>hi</b>" }] }],
    });
    const read = await getPublishedPost(db(), post.slug);
    if (!read) throw new Error("Expected the post.");
    const markdown = postMarkdown(read);
    expect(markdown.startsWith("# A \\*title\\*\n\n")).toBe(true);
    expect(markdown).toContain("\\<b\\>hi\\</b\\>");
    expect(markdown).toMatch(/Published \d{4}-\d{2}-\d{2}/);
  });

  it("lists live posts in llms.txt as links to the Markdown pages", async () => {
    const post = await live("First post");
    const { items } = await listPublishedPosts(db());
    const text = llmsText(
      { siteName: "My Site" },
      { tagline: "Words." },
      items,
      "https://example.com",
    );
    expect(text).toContain("# My Site");
    expect(text).toContain("> Words.");
    expect(text).toContain(`- [First post](https://example.com/${post.slug}.md)`);
    expect(llmsText({ siteName: "S" }, { tagline: "" }, [], "").includes("> ")).toBe(false);
  });
});
