import { env } from "cloudflare:test";
import { listPublishedPageAddresses, listPublishedPosts } from "@altpress/core";
import { createDb, posts } from "@altpress/db";
import { beforeEach, describe, expect, it } from "vitest";
import { sitemapXml } from "../src/reader";
import { resetDatabase } from "./migrate";

const db = () => createDb(env.DB);

let n = 0;
async function add(slug: string, fields: Partial<typeof posts.$inferInsert> = {}) {
  n += 1;
  await db()
    .insert(posts)
    .values({
      id: `pst_${String(n).padStart(24, "0")}`,
      title: slug,
      slug,
      content: '{"type":"doc","content":[]}',
      kind: "page" as const,
      status: "published" as const,
      publishedAt: new Date(`2026-01-0${n}T10:00:00Z`),
      createdByType: "user" as const,
      createdById: "usr_00000000000000000000000a",
      ...fields,
    });
}

beforeEach(async () => {
  await resetDatabase();
  n = 0;
});

describe("listPublishedPageAddresses", () => {
  it("lists only live pages, oldest first, and no posts", async () => {
    await add("contact");
    await add("about");
    await add("a-post", { kind: "post" });
    await add("hidden-draft", { status: "draft", publishedAt: null });
    await add("removed", { deletedAt: new Date() });
    const found = await listPublishedPageAddresses(db());
    expect(found.map((page) => page.slug)).toEqual(["contact", "about"]);
    expect(found[0]?.publishedAt).toEqual(new Date("2026-01-01T10:00:00Z"));
    // The post list does not show pages, so the two lists never overlap.
    expect((await listPublishedPosts(db())).items.map((post) => post.slug)).toEqual(["a-post"]);
  });

  it("stops at the limit, and treats a bad limit as 1 or 500", async () => {
    for (const slug of ["a", "b", "c"]) await add(slug);
    expect(await listPublishedPageAddresses(db(), 2)).toHaveLength(2);
    expect(await listPublishedPageAddresses(db(), 0)).toHaveLength(1);
    expect(await listPublishedPageAddresses(db(), 5000)).toHaveLength(3);
  });

  it("never gives more than 500", async () => {
    for (let i = 0; i < 126; i += 1) {
      const rows = Array.from({ length: 4 }, () => {
        n += 1;
        return {
          id: `pst_${String(n).padStart(24, "0")}`,
          title: `Page ${n}`,
          slug: `page-${n}`,
          content: '{"type":"doc","content":[]}',
          kind: "page" as const,
          status: "published" as const,
          publishedAt: new Date(2026, 0, 1, 0, 0, n),
          createdByType: "user" as const,
          createdById: "usr_00000000000000000000000a",
        };
      });
      await db().insert(posts).values(rows);
    }
    expect(await listPublishedPageAddresses(db(), 5000)).toHaveLength(500);
    expect(await listPublishedPageAddresses(db())).toHaveLength(500);
  });

  it("gives an empty list when there is no page", async () => {
    await add("a-post", { kind: "post" });
    expect(await listPublishedPageAddresses(db())).toEqual([]);
  });

  it("makes sitemap lines the same way as for a post", async () => {
    await add("about");
    const xml = sitemapXml("https://news.example.test", await listPublishedPageAddresses(db()));
    expect(xml).toContain(
      "<url><loc>https://news.example.test/about</loc><lastmod>2026-01-01T10:00:00.000Z</lastmod></url>",
    );
  });
});
