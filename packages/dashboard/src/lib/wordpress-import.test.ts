import { describe, expect, it } from "vitest";
import { ApiProblem } from "./settings-api";
import { type PostResult, STOP_AFTER_FAILURES } from "./substack-import";
import { importWordpressPosts, type WordpressPostToSend } from "./wordpress-import";

const HEAD = `<rss xmlns:wp="x"><channel><title>T</title><wp:wxr_version>1.2</wp:wxr_version><wp:base_blog_url>https://blog.example.org</wp:base_blog_url>`;
const item = (id: number) =>
  `<item><title>Post ${id}</title><link>https://blog.example.org/${id}/</link><content:encoded><![CDATA[Words ${id}]]></content:encoded><wp:post_id>${id}</wp:post_id><wp:post_name>post-${id}</wp:post_name><wp:status>publish</wp:status><wp:post_type>post</wp:post_type><category domain="post_tag">Tag ${id}</category><category domain="category" nicename="news">News</category></item>`;
const file = (count: number, tail = "</channel></rss>") =>
  new Blob([HEAD, ...Array.from({ length: count }, (_, i) => item(i + 1)), tail]);
const added = (extra: Partial<PostResult> = {}): PostResult => ({
  postId: "pst_x",
  created: true,
  pictures: { copied: 0, failed: 0, skipped: 0 },
  ...extra,
});
const SITE = "https://blog.example.org";

describe("importWordpressPosts", () => {
  it("sends every post in order with its parts, and reports each one", async () => {
    const sent: WordpressPostToSend[] = [];
    const progress: [number, string][] = [];
    const result = await importWordpressPosts(
      file(2),
      SITE,
      async (body) => {
        sent.push(body);
        return added();
      },
      (done, outcome) => progress.push([done, outcome.status]),
    );
    expect(result.stopped).toBe("none");
    expect(sent[0]).toEqual({
      siteUrl: SITE,
      sourceId: "1",
      type: "post",
      title: "Post 1",
      slug: "post-1",
      path: "/1/",
      tags: ["Tag 1"],
      category: "News",
      html: "<p>Words 1</p>",
    });
    expect(sent.map((post) => post.sourceId)).toEqual(["1", "2"]);
    expect(progress).toEqual([
      [1, "added"],
      [2, "added"],
    ]);
  });

  it("says a post was already there, and tries once more after a network error", async () => {
    let calls = 0;
    const result = await importWordpressPosts(
      file(2),
      SITE,
      async () => {
        calls += 1;
        if (calls === 1) throw new ApiProblem("network_error", "offline", null);
        return added({ created: calls !== 3 });
      },
      () => {},
    );
    expect(calls).toBe(3);
    expect(result.outcomes.map((item) => item.status)).toEqual(["added", "already"]);
  });

  it("does not try again after an answer from the server, and keeps its message", async () => {
    let calls = 0;
    const result = await importWordpressPosts(
      file(1),
      SITE,
      async () => {
        calls += 1;
        throw new ApiProblem("invalid_input", "This post is too big to import.", null);
      },
      () => {},
    );
    expect(calls).toBe(1);
    expect(result.outcomes[0]).toMatchObject({
      status: "failed",
      message: "This post is too big to import.",
    });
    const other = await importWordpressPosts(
      file(1),
      SITE,
      async () => {
        throw new Error("odd");
      },
      () => {},
    );
    expect(other.outcomes[0]?.message).toBe("This post could not be imported.");
  });

  it("stops after several failures in a row, and a good post in between resets the count", async () => {
    let calls = 0;
    const stopped = await importWordpressPosts(
      file(10),
      SITE,
      async () => {
        calls += 1;
        throw new ApiProblem("internal_error", "no", null);
      },
      () => {},
    );
    expect(stopped.stopped).toBe("failures");
    expect(calls).toBe(STOP_AFTER_FAILURES);
    let n = 0;
    const mixed = await importWordpressPosts(
      file(8),
      SITE,
      async () => {
        n += 1;
        if (n % 3 !== 0) throw new ApiProblem("internal_error", "no", null);
        return added();
      },
      () => {},
    );
    expect(mixed.stopped).toBe("none");
    expect(mixed.outcomes).toHaveLength(8);
  });

  it("stops when asked, before the next post", async () => {
    const control = new AbortController();
    const result = await importWordpressPosts(
      file(5),
      SITE,
      async () => added(),
      (done) => {
        if (done === 2) control.abort();
      },
      control.signal,
    );
    expect(result.stopped).toBe("cancelled");
    expect(result.outcomes).toHaveLength(2);
  });

  it("stops with what it has when the file cannot be read to the end", async () => {
    const broken = new Blob([HEAD, item(1), `<item>${"a".repeat(21 * 1024 * 1024)}`]);
    const result = await importWordpressPosts(
      broken,
      SITE,
      async () => added(),
      () => {},
    );
    expect(result.stopped).toBe("failures");
    expect(result.outcomes).toHaveLength(1);
  });
});
