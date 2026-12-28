import { describe, expect, it } from "vitest";
import { importWordpressPosts, postsAndPages, wordpressSummary } from "./wordpress-import";

const outcome = (status: "added" | "already" | "failed", type: "post" | "page") => ({
  sourceId: "1",
  title: "x",
  status,
  type,
  pictures: { copied: 0, failed: 0, skipped: 0 },
  message: null,
});

describe("posts and pages in the words the writer reads", () => {
  it("counts posts and pages apart", () => {
    expect(postsAndPages([])).toBe("0 posts");
    expect(postsAndPages([{ type: "post" }])).toBe("1 post");
    expect(postsAndPages([{}, { type: "post" }])).toBe("2 posts");
    expect(postsAndPages([{ type: "page" }])).toBe("1 page");
    expect(postsAndPages([{ type: "page" }, { type: "page" }])).toBe("2 pages");
    expect(postsAndPages([{ type: "post" }, { type: "page" }, { type: "page" }])).toBe(
      "1 post and 2 pages",
    );
  });

  it("says how a run went, with pages counted", () => {
    expect(
      wordpressSummary([
        outcome("added", "post"),
        outcome("added", "page"),
        outcome("already", "page"),
        outcome("failed", "post"),
      ]),
    ).toBe("1 post and 1 page added as drafts, 1 was already there, 1 could not be imported.");
    expect(wordpressSummary([])).toBe("0 posts added as drafts.");
    expect(wordpressSummary([outcome("already", "post"), outcome("already", "post")])).toBe(
      "0 posts added as drafts, 2 were already there.",
    );
  });
});

describe("importWordpressPosts with a page", () => {
  const file = new Blob([
    `<rss xmlns:wp="x"><channel><title>T</title><wp:wxr_version>1.2</wp:wxr_version><wp:base_blog_url>https://blog.example.org</wp:base_blog_url>`,
    `<item><title>About</title><link>https://blog.example.org/about/</link><content:encoded><![CDATA[Words]]></content:encoded><wp:post_id>5</wp:post_id><wp:post_name>about</wp:post_name><wp:status>publish</wp:status><wp:post_type>page</wp:post_type></item>`,
    "</channel></rss>",
  ]);

  it("sends the type, and keeps it on the outcome, also when the send fails", async () => {
    const sent: string[] = [];
    const ok = await importWordpressPosts(
      file,
      "https://blog.example.org",
      async (post) => {
        sent.push(post.type);
        return {
          postId: "pst_x",
          redirect: null,
          created: true,
          pictures: { copied: 0, failed: 0, skipped: 0 },
        };
      },
      () => {},
    );
    expect(sent).toEqual(["page"]);
    expect(ok.outcomes[0]).toMatchObject({ type: "page", status: "added" });
    const bad = await importWordpressPosts(
      file,
      "https://blog.example.org",
      async () => {
        throw new Error("no");
      },
      () => {},
    );
    expect(bad.outcomes[0]).toMatchObject({ type: "page", status: "failed" });
  });
});
