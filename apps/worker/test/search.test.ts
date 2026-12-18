import { env } from "cloudflare:test";
import {
  type Actor,
  createDraft,
  deletePost,
  healSearch,
  MAX_SEARCH_QUERY_LENGTH,
  publishDue,
  publishPost,
  restorePost,
  searchMatch,
  searchPublishedPosts,
  searchText,
  unpublishPost,
  updatePost,
} from "@altpress/core";
import { createDb, eq, posts, sql } from "@altpress/db";
import { beforeEach, describe, expect, it } from "vitest";
import { runClock } from "../src/clock";
import { resetDatabase } from "./migrate";

const db = () => createDb(env.DB);
const owner: Actor = { type: "user", id: "usr_00000000000000000000000a", role: "owner" };

const doc = (...paragraphs: string[]) => ({
  type: "doc",
  content: paragraphs.map((text) => ({ type: "paragraph", content: [{ type: "text", text }] })),
});

/** Makes a live post. */
async function live(title: string, body = "", tags: string[] = []) {
  const { post } = await createDraft(db(), owner, { title, content: doc(body), tags });
  await publishPost(db(), owner, post.id);
  return post.id;
}
async function draft(title: string, body = "") {
  return (await createDraft(db(), owner, { title, content: doc(body) })).post.id;
}
const found = async (text: string) => (await searchPublishedPosts(db(), text)).map((hit) => hit.id);
const indexed = async () =>
  (await env.DB.prepare("select post_id from post_search").all<{ post_id: string }>()).results.map(
    (row) => row.post_id,
  );

beforeEach(resetDatabase);

describe("searchMatch", () => {
  it("keeps letters and numbers, quotes every word and makes the last a prefix", () => {
    expect(searchMatch("Hello World")).toBe('"hello" "world"*');
    expect(searchMatch("  one  ")).toBe('"one"*');
    expect(searchMatch("budget 2026")).toBe('"budget" "2026"*');
    expect(searchMatch("नमस्ते दुनिया")).toBe('"नमस्ते" "दुनिया"*');
  });

  it("removes every character that FTS5 treats as syntax", () => {
    const hostile = ['"', "*", "(", ")", "-", "+", ":", "^", "{", "}", "'", "\\", ";", "--", "/*"];
    for (const mark of hostile) {
      expect(searchMatch(`${mark}cat${mark}`), mark).toBe('"cat"*');
    }
    expect(searchMatch('title:secret OR NEAR(a b) "x')).toBe(
      '"title" "secret" "or" "near" "a" "b" "x"*',
    );
  });

  it("gives null when there is nothing to look for", () => {
    for (const text of ["", "   ", '"', "***", "-- --", "()"])
      expect(searchMatch(text), text).toBeNull();
  });

  it("uses at most 8 words and the first 100 characters", () => {
    const nine = searchMatch("a b c d e f g h i");
    expect(nine?.split(" ")).toHaveLength(8);
    expect(searchMatch(`${"x".repeat(MAX_SEARCH_QUERY_LENGTH)}tail`)).toBe(
      `"${"x".repeat(MAX_SEARCH_QUERY_LENGTH)}"*`,
    );
  });
});

describe("searchText", () => {
  it("joins the words of every block with a space and ignores bad input", () => {
    const content = JSON.stringify({
      type: "doc",
      content: [
        { type: "heading", content: [{ type: "text", text: "Head" }] },
        {
          type: "paragraph",
          content: [
            { type: "text", text: "one " },
            { type: "text", text: "two" },
          ],
        },
        {
          type: "bulletList",
          content: [
            {
              type: "listItem",
              content: [{ type: "paragraph", content: [{ type: "text", text: "item" }] }],
            },
          ],
        },
      ],
    });
    expect(searchText(content)).toBe("Head one two item");
    expect(searchText("not json")).toBe("");
    expect(searchText("null")).toBe("");
    expect(searchText('"text"')).toBe("");
  });
});

describe("what is in the index", () => {
  it("has a live post, found by its title, its text and its tags", async () => {
    const id = await live("Lighthouse keepers", "A paragraph about harbours and fog.", [
      "Maritime",
    ]);
    expect(await found("lighthouse")).toEqual([id]);
    expect(await found("harbours")).toEqual([id]);
    expect(await found("maritime")).toEqual([id]);
    expect(await found("lighthouse fog")).toEqual([id]);
    expect(await found("lighthouse volcano")).toEqual([]);
  });

  it("never has a draft, a scheduled post or a deleted post", async () => {
    await draft("Secret draft", "hidden words");
    const scheduled = await draft("Scheduled one", "hidden words");
    await publishPost(db(), owner, scheduled, {
      scheduledAt: new Date(Date.now() + 86_400_000).toISOString(),
    });
    const gone = await live("Deleted later", "hidden words");
    await deletePost(db(), owner, gone);
    expect(await found("hidden")).toEqual([]);
    expect(await indexed()).toEqual([]);
  });

  it("follows an edit of a live post: new words found, old words gone, tags too", async () => {
    const id = await live("Old title", "old body", ["Oldtag"]);
    await updatePost(db(), owner, id, {
      title: "Brand new title",
      content: doc("fresh body"),
      tags: ["Newtag"],
    });
    expect(await found("brand")).toEqual([id]);
    expect(await found("fresh")).toEqual([id]);
    expect(await found("newtag")).toEqual([id]);
    expect(await found("old")).toEqual([]);
    expect(await found("oldtag")).toEqual([]);
    expect(await indexed()).toEqual([id]);
  });

  it("does not add a draft when the draft is edited", async () => {
    const id = await draft("Draft title");
    await updatePost(db(), owner, id, { title: "Changed draft title" });
    expect(await indexed()).toEqual([]);
  });

  it("drops a post when it is taken down, and has it again when it is published again", async () => {
    const id = await live("Round trip", "some words");
    await unpublishPost(db(), owner, id);
    expect(await found("round")).toEqual([]);
    expect(await indexed()).toEqual([]);
    await publishPost(db(), owner, id);
    expect(await found("round")).toEqual([id]);
  });

  it("drops a deleted post and does not bring it back when it is restored (a restore is a draft)", async () => {
    const id = await live("Will be deleted", "words");
    await deletePost(db(), owner, id);
    expect(await found("deleted")).toEqual([]);
    await restorePost(db(), owner, id);
    expect(await found("deleted")).toEqual([]);
    expect(await indexed()).toEqual([]);
  });

  it("adds a post that the clock publishes at its time", async () => {
    const id = await draft("Clock post", "words");
    await publishPost(db(), owner, id, {
      scheduledAt: new Date(Date.now() + 3_600_000).toISOString(),
    });
    expect(await found("clock")).toEqual([]);
    expect(await publishDue(db(), new Date(Date.now() + 2 * 3_600_000))).toBe(1);
    expect(await found("clock")).toEqual([id]);
  });

  it("has one row for a post however many times it changes", async () => {
    const id = await live("Same post", "one");
    for (const text of ["two", "three", "four"]) {
      await updatePost(db(), owner, id, { content: doc(text) });
    }
    expect(await indexed()).toEqual([id]);
  });
});

describe("searching", () => {
  it("finds a word in any form (stemming) and the start of the last word, not the middle of a word", async () => {
    const id = await live("Running tips", "how to keep going", ["Gardens"]);
    expect(await found("run")).toEqual([id]);
    expect(await found("running")).toEqual([id]);
    expect(await found("tip")).toEqual([id]);
    expect(await found("gard")).toEqual([id]);
    expect(await found("unning")).toEqual([]);
    expect(await found("ardens")).toEqual([]);
  });

  it("finds words in Hindi, with their vowel signs", async () => {
    const id = await live("हिंदी समाचार", "नमस्ते दुनिया, आज की खबर");
    expect(await found("नमस्ते")).toEqual([id]);
    expect(await found("समाचार")).toEqual([id]);
    expect(await found("नमस्ते दुनिया")).toEqual([id]);
    expect(await found("दुनिया नमस्ते")).toEqual([id]);
    expect(await found("नमस्ते बारिश")).toEqual([]);
  });

  it("ignores case and accents", async () => {
    const id = await live("Café culture", "naïve readers");
    expect(await found("CAFE")).toEqual([id]);
    expect(await found("naive")).toEqual([id]);
  });

  it("puts a title match before a match only in the text", async () => {
    const inBody = await live("Something else", "this one is about gardens");
    const inTitle = await live("Gardens", "short");
    expect(await found("gardens")).toEqual([inTitle, inBody]);
  });

  it("gives at most 20 results", async () => {
    for (let index = 0; index < 22; index += 1) await live(`Common word ${index}`, "x");
    expect(await found("common")).toHaveLength(20);
  });

  it("gives a snippet of plain text with the match marked by two control characters", async () => {
    await live("Title", `${"filler ".repeat(40)}the needle is here ${"filler ".repeat(40)}`);
    const [hit] = await searchPublishedPosts(db(), "needle");
    expect(hit?.snippet).toContain("\u0001needle\u0002");
    expect(hit?.snippet.length).toBeLessThan(400);
  });

  it("never fails on hostile or odd input", async () => {
    await live("Normal post", "words");
    for (const text of [
      '"',
      '"unclosed',
      "OR",
      "AND",
      "NOT",
      "NEAR(a b)",
      "title:x",
      "body:x",
      "post_id:x",
      "*",
      "a*b",
      "(((",
      "))) ",
      "-x",
      "x -y",
      "'; select 1; --",
      "\\",
      "\u0000",
      "\u0001x\u0002",
      "😀",
      "x".repeat(5000),
    ]) {
      await expect(searchPublishedPosts(db(), text), JSON.stringify(text)).resolves.toBeInstanceOf(
        Array,
      );
    }
  });

  it("does not search the post id", async () => {
    const id = await live("Plain title", "plain words");
    expect(await found(id)).toEqual([]);
  });

  it("returns only what a reader may see", async () => {
    await live("Visible post", "words", ["Topic"]);
    const [hit] = await searchPublishedPosts(db(), "visible");
    expect(Object.keys(hit ?? {}).sort()).toEqual(
      [
        "author",
        "category",
        "cover",
        "id",
        "publishedAt",
        "seoDescription",
        "seoTitle",
        "slug",
        "snippet",
        "subtitle",
        "tags",
        "title",
      ].sort(),
    );
  });

  it("never returns an index row whose post is not live, even if the row is left behind", async () => {
    const id = await draft("Left behind", "stale words");
    await env.DB.prepare(
      "insert into post_search (post_id, title, body, tags) values (?, 'Left behind', 'stale words', '')",
    )
      .bind(id)
      .run();
    expect(await found("stale")).toEqual([]);
  });
});

describe("healing the index", () => {
  it("adds live posts that have no row, and removes rows of posts that are not live", async () => {
    const old = await live("Existed before search", "words");
    await env.DB.prepare("delete from post_search").run();
    expect(await found("existed")).toEqual([]);
    const taken = await live("Taken down quietly", "words");
    await db().update(posts).set({ status: "draft" }).where(eq(posts.id, taken));
    expect(await indexed()).toContain(taken);
    expect(await healSearch(db())).toBe(1);
    expect(await found("existed")).toEqual([old]);
    expect(await indexed()).toEqual([old]);
    expect(await healSearch(db())).toBe(0);
  });

  it("removes the row of a post that was deleted but still says published", async () => {
    const id = await live("Deleted by hand", "words");
    await db().update(posts).set({ deletedAt: new Date() }).where(eq(posts.id, id));
    expect(await indexed()).toEqual([id]);
    await healSearch(db());
    expect(await indexed()).toEqual([]);
  });

  it("removes a row whose post is gone for good", async () => {
    const id = await live("Short life", "words");
    await db().run(sql`delete from posts where id = ${id}`);
    await healSearch(db());
    expect(await indexed()).toEqual([]);
  });

  it("adds at most 50 posts a run", async () => {
    for (let index = 0; index < 52; index += 1) await live(`Many ${index}`, "x");
    await env.DB.prepare("delete from post_search").run();
    expect(await healSearch(db())).toBe(50);
    expect(await healSearch(db())).toBe(2);
    expect(await indexed()).toHaveLength(52);
  });

  it("runs with the 5-minute clock", async () => {
    await live("Clock heals", "words");
    await env.DB.prepare("delete from post_search").run();
    await runClock(db());
    expect(await found("heals")).toHaveLength(1);
  });
});

describe("the address /search", () => {
  it("is reserved, so a post cannot take it", async () => {
    const id = await draft("Search");
    await expect(updatePost(db(), owner, id, { slug: "search" })).rejects.toMatchObject({
      code: "invalid_input",
    });
    const made = (await createDraft(db(), owner, { title: "Search" })).post;
    expect(made.slug).not.toBe("search");
  });
});
