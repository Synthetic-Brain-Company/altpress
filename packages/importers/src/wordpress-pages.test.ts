import { describe, expect, it } from "vitest";
import { listWordpress, wordpressPosts } from "./wordpress";

const HEAD = `<?xml version="1.0" encoding="UTF-8" ?>
<rss version="2.0" xmlns:wp="http://wordpress.org/export/1.2/" xmlns:content="http://purl.org/rss/1.0/modules/content/">
<channel>
<title>The Example Notebook</title>
<link>https://blog.example.org</link>
<wp:wxr_version>1.2</wp:wxr_version>
<wp:base_blog_url>https://blog.example.org</wp:base_blog_url>
`;

function item(type: string, id: string, status = "publish", extra = "") {
  return `<item>
<title>Item ${id}</title>
<link>https://blog.example.org/item-${id}/</link>
<content:encoded><![CDATA[<p>Body ${id}</p>]]></content:encoded>
<wp:post_id>${id}</wp:post_id>
<wp:post_date_gmt><![CDATA[2020-05-01 08:30:00]]></wp:post_date_gmt>
<wp:post_name><![CDATA[item-${id}]]></wp:post_name>
<wp:status><![CDATA[${status}]]></wp:status>
<wp:post_type><![CDATA[${type}]]></wp:post_type>
${extra}</item>
`;
}
const wxr = (...items: string[]) => new Blob([HEAD, ...items, "</channel></rss>"]);

const TERMS =
  '<category domain="category" nicename="news"><![CDATA[News]]></category><category domain="post_tag" nicename="a"><![CDATA[Alpha]]></category>';

describe("WordPress pages", () => {
  it("lists a page next to the posts, with its type", async () => {
    const found = await listWordpress(wxr(item("post", "1"), item("page", "2")));
    expect(found.posts.map((entry) => [entry.sourceId, entry.type])).toEqual([
      ["1", "post"],
      ["2", "page"],
    ]);
    expect(found.skipped).toEqual([]);
  });

  it("gives the page text and address like a post", async () => {
    const out = [];
    for await (const entry of wordpressPosts(wxr(item("page", "2")))) out.push(entry);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({
      sourceId: "2",
      type: "page",
      slug: "item-2",
      path: "/item-2/",
      date: "2020-05-01T08:30:00.000Z",
      html: "<p>Body 2</p>",
    });
  });

  it("leaves out the tags and category of a page, and keeps them on a post", async () => {
    const out = [];
    for await (const entry of wordpressPosts(
      wxr(item("page", "2", "publish", TERMS), item("post", "3", "publish", TERMS)),
    )) {
      out.push(entry);
    }
    expect(out.map((entry) => [entry.type, entry.tags, entry.category])).toEqual([
      ["page", [], null],
      ["post", ["Alpha"], "News"],
    ]);
  });

  it("leaves out a page in the trash and a page that WordPress made by itself", async () => {
    const found = await listWordpress(
      wxr(item("page", "2", "trash"), item("page", "3", "auto-draft"), item("page", "4", "draft")),
    );
    expect(found.posts.map((entry) => entry.sourceId)).toEqual(["4"]);
    expect(found.skipped).toEqual([{ title: "Item 2", reason: "It is in the WordPress trash." }]);
  });
});
