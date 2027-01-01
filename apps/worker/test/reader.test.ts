import { env } from "cloudflare:test";
import {
  type Actor,
  createDraft,
  deletePost,
  getPublishedPost,
  listPublishedPosts,
  listPublishedWithContent,
  publishPost,
  unpublishPost,
} from "@altpress/core";
import { createDb, eq, posts } from "@altpress/db";
import { beforeEach, describe, expect, it } from "vitest";
import {
  cdata,
  escapeXml,
  llmsText,
  postMarkdown,
  READER_HEADERS,
  robotsText,
  rssXml,
  sitemapXml,
  siteOrigin,
} from "../src/reader";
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
      "author",
      "category",
      "cover",
      "id",
      "publishedAt",
      "seoDescription",
      "seoTitle",
      "slug",
      "subtitle",
      "tags",
      "title",
    ]);
    const full = await getPublishedPost(db(), "hello");
    expect(Object.keys(full ?? {}).sort()).toEqual([
      "author",
      "category",
      "content",
      "cover",
      "id",
      "isSample",
      "publishedAt",
      "seoDescription",
      "seoTitle",
      "slug",
      "subtitle",
      "tags",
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

describe("sitemap, RSS and robots", () => {
  const origin = "https://example.com";
  const text = (words: string) => ({
    type: "doc",
    content: [{ type: "paragraph", content: [{ type: "text", text: words }] }],
  });

  it("escapes text for XML and drops characters XML cannot hold", () => {
    expect(escapeXml(`a&b <c> "d" 'e'`)).toBe("a&amp;b &lt;c&gt; &quot;d&quot; &apos;e&apos;");
    expect(escapeXml("a\u0000b\u0008c\ufffed")).toBe("abcd");
    expect(escapeXml("tab\tand\nline")).toBe("tab\tand\nline");
  });

  it("lists the home page and each live post in the sitemap, and nothing else", async () => {
    await live("First", undefined, new Date("2026-02-01T00:00:00Z"));
    await createDraft(db(), owner, { title: "A draft" });
    const taken = await live("Taken down");
    await unpublishPost(db(), owner, taken.id);
    const xml = sitemapXml(origin, (await listPublishedPosts(db())).items);
    expect(xml).toContain("<loc>https://example.com/</loc>");
    expect(xml).toContain("<loc>https://example.com/first</loc>");
    expect(xml).toContain("<lastmod>2026-02-01T00:00:00.000Z</lastmod>");
    expect(xml).not.toContain("a-draft");
    expect(xml).not.toContain("taken-down");
    expect(xml.match(/<url>/g)).toHaveLength(2);
  });

  it("builds a feed with the full text as safe HTML and escaped titles", async () => {
    await live(
      "Rent & <gold>",
      text("Hello ]]> world <script>alert(1)</script>"),
      new Date("2026-03-01T10:00:00Z"),
    );
    const items = await listPublishedWithContent(db(), 20);
    const xml = rssXml({ siteName: "Small Print" }, { tagline: "Plain words" }, items, origin);
    expect(xml).toContain("<title>Rent &amp; &lt;gold&gt;</title>");
    expect(xml).toContain('<guid isPermaLink="true">https://example.com/rent-gold</guid>');
    expect(xml).toContain("<pubDate>Sun, 01 Mar 2026 10:00:00 GMT</pubDate>");
    expect(xml).toContain("<description>Plain words</description>");
    expect(xml).not.toContain("<script>");
    // The CDATA block is never closed early by text from the post.
    const block = xml.match(/<content:encoded>([\s\S]*)<\/content:encoded>/)?.[1] ?? "";
    expect(block.replace(/]]]]><!\[CDATA\[>/g, "")).not.toContain("]]>".repeat(2));
    expect(block.startsWith("<![CDATA[")).toBe(true);
    expect(block.endsWith("]]>")).toBe(true);
  });

  it("never lets text close a CDATA block early", () => {
    expect(cdata("a]]>b")).toBe("<![CDATA[a]]]]><![CDATA[>b]]>");
    expect(cdata("plain")).toBe("<![CDATA[plain]]>");
    expect(cdata("a\u0000b")).toBe("<![CDATA[ab]]>");
  });

  it("builds an empty feed with no items and no date", () => {
    const xml = rssXml({ siteName: "Small Print" }, { tagline: "" }, [], origin);
    expect(xml).not.toContain("<item>");
    expect(xml).not.toContain("lastBuildDate");
    expect(xml).toContain("<description>Small Print</description>");
  });

  it("keeps the feed to the newest posts, at most 50", async () => {
    await live("Old", undefined, new Date("2026-01-01T00:00:00Z"));
    await live("New", undefined, new Date("2026-06-01T00:00:00Z"));
    expect((await listPublishedWithContent(db(), 1)).map((post) => post.title)).toEqual(["New"]);
    expect((await listPublishedWithContent(db(), 500)).length).toBe(2);
  });

  it("tells search engines to skip the dashboard and the API, and where the sitemap is", () => {
    const text = robotsText(origin);
    expect(text).toContain("Disallow: /admin");
    expect(text).toContain("Disallow: /api/");
    expect(text).toContain("Sitemap: https://example.com/sitemap.xml");
  });
});
