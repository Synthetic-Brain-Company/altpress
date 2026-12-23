import { describe, expect, it } from "vitest";
import { listSubstackPosts } from "./substack";
import { buildZip } from "./test-zip";
import { ZipReadError } from "./zip-read";

const HEADER =
  "post_id,post_date,is_published,email_sent_at,inbox_sent_at,type,audience,title,subtitle,podcast_url";
const csv = (...rows: string[]) => [HEADER, ...rows].join("\n");

describe("listSubstackPosts", () => {
  it("lists posts and reads their files", async () => {
    const zip = await buildZip({
      "posts.csv": csv(
        '111.first-post,2026-01-05T10:00:00.000Z,true,2026-01-05T10:00:00.000Z,,newsletter,everyone,"Hello, world","A ""small"" start",',
        "222.draft-idea,,false,,,newsletter,only_paid,Draft idea,,",
        "333.listen,2026-02-01T08:30:00.000Z,true,,,podcast,everyone,Listen,,https://example.org/a.mp3",
      ),
      "posts/111.first-post.html": "<p>One</p>",
      "posts/222.draft-idea.html": "<p>Two</p>",
      "posts/333.listen.html": "<p>Three</p>",
    });
    const result = await listSubstackPosts(zip);
    expect(result.skipped).toEqual([]);
    expect(result.posts).toEqual([
      {
        sourceId: "111.first-post",
        slug: "first-post",
        title: "Hello, world",
        subtitle: 'A "small" start',
        kind: "newsletter",
        isPublished: true,
        audience: "everyone",
        date: "2026-01-05T10:00:00.000Z",
        file: "posts/111.first-post.html",
      },
      {
        sourceId: "222.draft-idea",
        slug: "draft-idea",
        title: "Draft idea",
        subtitle: "",
        kind: "newsletter",
        isPublished: false,
        audience: "only_paid",
        date: null,
        file: "posts/222.draft-idea.html",
      },
      expect.objectContaining({ sourceId: "333.listen", kind: "podcast" }),
    ]);
    expect(await result.html(result.posts[0] as never)).toBe("<p>One</p>");
    expect(await result.html(result.posts[1] as never)).toBe("<p>Two</p>");
  });

  it("skips notes and threads, and posts whose file is missing, and says why", async () => {
    const zip = await buildZip({
      "posts.csv": csv(
        "1.a-note,,true,,,thread,everyone,A note,,",
        "2.lost,,true,,,newsletter,everyone,Lost post,,",
        "3.ok,,true,,,newsletter,everyone,Fine,,",
      ),
      "posts/3.ok.html": "<p>ok</p>",
    });
    const result = await listSubstackPosts(zip);
    expect(result.posts.map((post) => post.sourceId)).toEqual(["3.ok"]);
    expect(result.skipped).toEqual([
      { title: "A note", reason: "It is a thread, not a post." },
      { title: "Lost post", reason: "Its file is not in the zip." },
    ]);
  });

  it("gives a title to a post with none, and ignores a bad date and blank rows", async () => {
    const zip = await buildZip({
      "posts.csv": csv("4.x,not a date,true,,,newsletter,everyone,,,", ",,,,,,,,,"),
      "posts/4.x.html": "<p>x</p>",
    });
    const result = await listSubstackPosts(zip);
    expect(result.posts).toEqual([expect.objectContaining({ title: "Untitled", date: null })]);
  });

  it("works with the columns in another order, and takes a post id with no dot", async () => {
    const zip = await buildZip({
      "posts.csv": "title,post_id,type\nT,99,newsletter",
      "posts/99.html": "<p>x</p>",
    });
    const [post] = (await listSubstackPosts(zip)).posts;
    expect(post).toMatchObject({ sourceId: "99", slug: "99", title: "T", isPublished: false });
  });

  it("refuses a zip that is not a Substack export", async () => {
    await expect(listSubstackPosts(await buildZip({ "other.txt": "x" }))).rejects.toThrow(
      "posts.csv is missing",
    );
    await expect(listSubstackPosts(await buildZip({ "posts.csv": "a,b\n1,2" }))).rejects.toThrow(
      "no post_id",
    );
    await expect(listSubstackPosts(new Blob(["nope nope nope nope nope"]))).rejects.toBeInstanceOf(
      ZipReadError,
    );
  });
});
