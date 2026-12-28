import { describe, expect, it } from "vitest";
import { listWordpress, wordpressPosts } from "./wordpress";
import { XmlReadError } from "./xml";

const HEAD = `<?xml version="1.0" encoding="UTF-8" ?>
<rss version="2.0" xmlns:wp="http://wordpress.org/export/1.2/" xmlns:content="http://purl.org/rss/1.0/modules/content/">
<channel>
<title>The Example Notebook</title>
<link>https://www.example.org</link>
<wp:wxr_version>1.2</wp:wxr_version>
<wp:base_site_url>https://www.example.org</wp:base_site_url>
<wp:base_blog_url>https://blog.example.org</wp:base_blog_url>
`;

function item(fields: Record<string, string>, extra = "") {
  const f = {
    title: "A post",
    link: "https://blog.example.org/2020/05/a-post/",
    id: "10",
    type: "post",
    status: "publish",
    name: "a-post",
    date: "2020-05-01 08:30:00",
    content: "<p>Body</p>",
    ...fields,
  };
  return `<item>
<title>${f.title}</title>
<link>${f.link}</link>
<content:encoded><![CDATA[${f.content}]]></content:encoded>
<wp:post_id>${f.id}</wp:post_id>
<wp:post_date_gmt><![CDATA[${f.date}]]></wp:post_date_gmt>
<wp:post_name><![CDATA[${f.name}]]></wp:post_name>
<wp:status><![CDATA[${f.status}]]></wp:status>
<wp:post_type><![CDATA[${f.type}]]></wp:post_type>
${extra}</item>
`;
}
const wxr = (...items: string[]) => new Blob([HEAD, ...items, "</channel></rss>"]);

describe("listWordpress", () => {
  it("reads the site, the posts and what is left out", async () => {
    const found = await listWordpress(
      wxr(
        item(
          { id: "1", title: "First &amp; best" },
          '<category domain="category" nicename="uncategorized"><![CDATA[Uncategorized]]></category><category domain="category" nicename="news"><![CDATA[News]]></category><category domain="post_tag" nicename="a"><![CDATA[Alpha]]></category><category domain="post_tag" nicename="b"><![CDATA[Beta]]></category>',
        ),
        item({ id: "2", title: "About", type: "page" }),
        item({ id: "3", title: "Old", status: "trash" }),
        item({ id: "4", title: "pic.jpg", type: "attachment", status: "inherit" }),
        item({ id: "5", title: "", type: "nav_menu_item" }),
        item({ id: "6", title: "Auto", status: "auto-draft" }),
        item({ id: "7", title: "A product", type: "product" }),
        item({
          id: "8",
          title: "Draft idea",
          status: "draft",
          name: "",
          link: "https://blog.example.org/?p=8",
          date: "0000-00-00 00:00:00",
        }),
      ),
    );
    expect(found.site).toEqual({
      title: "The Example Notebook",
      url: "https://blog.example.org",
      host: "blog.example.org",
    });
    expect(found.posts).toEqual([
      {
        sourceId: "1",
        type: "post",
        title: "First & best",
        slug: "a-post",
        path: "/2020/05/a-post/",
        date: "2020-05-01T08:30:00.000Z",
        status: "publish",
        tags: ["Alpha", "Beta"],
        category: "News",
      },
      {
        sourceId: "2",
        type: "page",
        title: "About",
        slug: "a-post",
        path: "/2020/05/a-post/",
        date: "2020-05-01T08:30:00.000Z",
        status: "publish",
        tags: [],
        category: null,
      },
      {
        sourceId: "8",
        type: "post",
        title: "Draft idea",
        slug: "",
        path: "",
        date: null,
        status: "draft",
        tags: [],
        category: null,
      },
    ]);
    expect(found.posts[0]).not.toHaveProperty("html");
    expect(found.skipped).toEqual([
      { title: "Old", reason: "It is in the WordPress trash." },
      { title: "A product", reason: 'It is a "product", not a post.' },
    ]);
  });

  it("falls back to the site address, and drops www from the host", async () => {
    const head = HEAD.replace(/<wp:base_blog_url>.*<\/wp:base_blog_url>\n/, "");
    const found = await listWordpress(new Blob([head, item({}), "</channel></rss>"]));
    expect(found.site.url).toBe("https://www.example.org");
    expect(found.site.host).toBe("example.org");
  });

  it("refuses a file that is not a WordPress export", async () => {
    await expect(
      listWordpress(new Blob(["<rss><channel><item><title>x</title></item></channel></rss>"])),
    ).rejects.toThrow(XmlReadError);
    await expect(listWordpress(new Blob(["not xml at all"]))).rejects.toThrow(
      "not a WordPress export",
    );
    await expect(
      listWordpress(
        new Blob([
          HEAD.replace(/<wp:base_site_url>.*\n|<wp:base_blog_url>.*\n|<link>.*\n/g, ""),
          item({}),
          "</channel></rss>",
        ]),
      ),
    ).rejects.toThrow("does not say which site");
  });

  it("ignores an item that WordPress made by itself, even when it says it is a post", async () => {
    const found = await listWordpress(
      wxr(item({ id: "1", status: "inherit" }), item({ id: "2", status: "auto-draft" })),
    );
    expect(found.posts).toEqual([]);
    expect(found.skipped).toEqual([]);
  });

  it("leaves out an item with no ID, and a file with only a head gives no posts", async () => {
    const found = await listWordpress(wxr(item({ id: "" })));
    expect(found.posts).toEqual([]);
    expect(found.skipped[0]?.reason).toBe("It has no ID.");
    expect((await listWordpress(new Blob([HEAD, "</channel></rss>"]))).posts).toEqual([]);
  });

  it("names the first 200 things it leaves out and counts the rest", async () => {
    const items = Array.from({ length: 205 }, (_, i) =>
      item({ id: String(i + 1), title: `Thing ${i}`, type: "product" }),
    );
    const found = await listWordpress(wxr(...items));
    expect(found.skipped).toHaveLength(201);
    expect(found.skipped.at(-1)).toEqual({
      title: "5 more",
      reason: "They are left out for the same reasons.",
    });
  });
});

describe("wordpressPosts", () => {
  it("gives each post with its text turned into HTML, one at a time", async () => {
    const posts: string[] = [];
    for await (const post of wordpressPosts(
      wxr(
        item({ id: "1", content: "Plain words\n\nSecond paragraph" }),
        item({ id: "2", type: "product" }),
        item({ id: "3", content: "<!-- wp:paragraph --><p>Block</p><!-- /wp:paragraph -->" }),
      ),
    )) {
      posts.push(`${post.sourceId}: ${post.html}`);
    }
    expect(posts).toEqual(["1: <p>Plain words</p>\n<p>Second paragraph</p>", "3: <p>Block</p>"]);
  });

  it("reads a post that has a closing item tag inside its text", async () => {
    const posts = [];
    for await (const post of wordpressPosts(
      wxr(item({ content: "<pre>&lt;/item&gt; </item> x</pre>" }), item({ id: "11" })),
    )) {
      posts.push(post);
    }
    expect(posts.map((post) => post.sourceId)).toEqual(["10", "11"]);
    expect(posts[0]?.html).toContain("</item> x");
  });

  it("keeps an encoded slug as the letters it stands for", async () => {
    const [post] = await (async () => {
      const out = [];
      for await (const p of wordpressPosts(wxr(item({ name: "caf%c3%a9" })))) out.push(p);
      return out;
    })();
    expect(post?.slug).toBe("café");
    const [bad] = await (async () => {
      const out = [];
      for await (const p of wordpressPosts(wxr(item({ name: "%E0%A4%A" })))) out.push(p);
      return out;
    })();
    expect(bad?.slug).toBe("%E0%A4%A");
  });
});
