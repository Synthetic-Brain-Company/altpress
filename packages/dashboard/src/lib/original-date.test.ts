import { describe, expect, it } from "vitest";
import { originalDateLabel } from "./posts";
import { importPosts, type PostResult, type PostToSend } from "./substack-import";
import { importWordpressPosts, type WordpressPostToSend } from "./wordpress-import";

const result: PostResult = {
  postId: "pst_x",
  created: true,
  pictures: { copied: 0, failed: 0, skipped: 0 },
};

describe("originalDateLabel", () => {
  it("writes the day in plain words, in UTC", () => {
    expect(originalDateLabel("2019-03-01T08:00:00.000Z")).toBe("Fri, 1 Mar 2019");
    expect(originalDateLabel("2019-03-01T23:59:59.000Z")).toBe("Fri, 1 Mar 2019");
    expect(originalDateLabel("2020-12-31T00:00:00.000Z")).toBe("Thu, 31 Dec 2020");
  });

  it("is empty when there is no usable date", () => {
    for (const value of [null, undefined, "", "not a date"]) {
      expect(originalDateLabel(value), String(value)).toBe("");
    }
  });
});

describe("sending the date", () => {
  it("sends the Substack date when the post has one, and leaves it out for a draft", async () => {
    const sent: PostToSend[] = [];
    const base = { subtitle: "", slug: "s" };
    await importPosts(
      [
        { ...base, sourceId: "1", title: "Dated", date: "2019-03-01T08:00:00.000Z" },
        { ...base, sourceId: "2", title: "Draft", date: null },
        { ...base, sourceId: "3", title: "No field" },
      ],
      async () => "<p>x</p>",
      async (body) => {
        sent.push(body);
        return result;
      },
      () => {},
    );
    expect(sent[0]?.publishedAt).toBe("2019-03-01T08:00:00.000Z");
    expect("publishedAt" in (sent[1] ?? {})).toBe(false);
    expect("publishedAt" in (sent[2] ?? {})).toBe(false);
  });

  it("sends the WordPress date when the post has one, and leaves it out for a draft", async () => {
    const item = (id: number, date: string) =>
      `<item><title>P${id}</title><link>https://blog.example.org/${id}/</link><content:encoded><![CDATA[x]]></content:encoded><wp:post_id>${id}</wp:post_id><wp:post_date_gmt>${date}</wp:post_date_gmt><wp:post_name>p${id}</wp:post_name><wp:status>publish</wp:status><wp:post_type>post</wp:post_type></item>`;
    const file = new Blob([
      '<rss xmlns:wp="x"><channel><wp:wxr_version>1.2</wp:wxr_version><wp:base_blog_url>https://blog.example.org</wp:base_blog_url>',
      item(1, "2019-03-01 08:00:00"),
      item(2, "0000-00-00 00:00:00"),
      "</channel></rss>",
    ]);
    const sent: WordpressPostToSend[] = [];
    await importWordpressPosts(
      file,
      "https://blog.example.org",
      async (body) => {
        sent.push(body);
        return result;
      },
      () => {},
    );
    expect(sent[0]?.publishedAt).toBe("2019-03-01T08:00:00.000Z");
    expect("publishedAt" in (sent[1] ?? {})).toBe(false);
  });
});
