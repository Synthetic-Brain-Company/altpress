import { env } from "cloudflare:test";
import { createAuth } from "@altpress/auth";
import {
  createAgentKey,
  exportPosts,
  exportSummary,
  listExportMedia,
  recordSiteExport,
  saveTopic,
} from "@altpress/core";
import { createKeyRing } from "@altpress/crypto";
import {
  activityEntries,
  categories,
  createDb,
  eq,
  media,
  posts,
  postTags,
  subscribers,
  tags,
  user,
} from "@altpress/db";
import { createTestOutbox } from "@altpress/email";
import { ZIP_MAX_BYTES } from "@altpress/exporter";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { sizeProblem } from "../src/export-zip";
import { resetDatabase } from "./migrate";
import { readZip, textOf } from "./zip-reader";

const BASE_URL = "http://localhost:8787";
const AUTH_SECRET = "made-up-test-secret-that-is-long-enough-123456";
const MASTER_KEY = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
const RING = createKeyRing([{ version: 1, key: MASTER_KEY }]);
const owner = { type: "user", id: "usr_00000000000000000000000a", role: "owner" } as const;

const testEnv = {
  ...env,
  ENV: "test",
  SITE_URL: BASE_URL,
  BETTER_AUTH_SECRET: AUTH_SECRET,
  MASTER_KEY,
} as unknown as Env;
const db = () => createDb(env.DB);
const app = createApp();

async function signIn(email: string, role: "owner" | "editor" | "author") {
  const [person] = await db()
    .insert(user)
    .values({ name: "Example Person", email, emailVerified: true, role })
    .returning();
  const outbox = createTestOutbox({ ENV: "test" });
  const auth = createAuth({ db: db(), email: outbox, secret: AUTH_SECRET, baseURL: BASE_URL });
  const headers = new Headers({ origin: BASE_URL, host: "localhost:8787" });
  await auth.api.signInMagicLink({ body: { email }, headers });
  const url = outbox.messages.at(-1)?.text.match(/https?:\/\/\S+/)?.[0] ?? "";
  const token = new URL(url || BASE_URL).searchParams.get("token") ?? "";
  const response = await auth.api.magicLinkVerify({ query: { token }, headers, asResponse: true });
  const cookie = response.headers
    .getSetCookie()
    .map((line) => line.split(";")[0])
    .filter((pair) => pair?.includes("session_token"))
    .join("; ");
  return { cookie, id: person?.id ?? "" };
}

const download = (headers: Record<string, string>) =>
  app.request(`${BASE_URL}/api/v1/exports/site.zip`, { headers }, testEnv);

const MEDIA_ID = "med_AAAAAAAAAAAAAAAAAAAAAAAA";
const PICTURE_BYTES = new Uint8Array([137, 80, 78, 71, 0, 1, 2, 255, 254, 3]);

const doc = (...blocks: unknown[]) => JSON.stringify({ type: "doc", content: blocks });
const paragraph = (text: string) => ({
  type: "paragraph",
  content: [{ type: "text", text }],
});

let slugCount = 0;
async function addPost(values: Partial<typeof posts.$inferInsert> = {}) {
  slugCount += 1;
  const [row] = await db()
    .insert(posts)
    .values({
      title: `Post ${slugCount}`,
      slug: `post-${slugCount}`,
      content: doc(paragraph(`Words ${slugCount}`)),
      createdByType: "user",
      createdById: owner.id,
      ...values,
    })
    .returning();
  return row as typeof posts.$inferSelect;
}

async function addPicture(withBytes = true) {
  await db().insert(media).values({
    id: MEDIA_ID,
    filename: "my cat.png",
    contentType: "image/png",
    byteSize: PICTURE_BYTES.length,
    width: 10,
    height: 10,
    createdByType: "user",
    createdById: owner.id,
  });
  if (withBytes) {
    await env.BUCKET.put(`media/${MEDIA_ID}`, PICTURE_BYTES, {
      httpMetadata: { contentType: "image/png" },
    });
  }
}

beforeEach(async () => {
  await resetDatabase();
  await env.BUCKET.delete(`media/${MEDIA_ID}`);
  slugCount = 0;
});

async function fullSite() {
  const cookie = (await signIn("owner@example.test", "owner")).cookie;
  const author = await signIn("writer@example.test", "editor");
  const [tag] = await db().insert(tags).values({ name: "Travel", slug: "travel" }).returning();
  const [category] = await db()
    .insert(categories)
    .values({ name: "Essays", slug: "essays" })
    .returning();
  await addPicture();
  const live = await addPost({
    title: 'A "quoted" title',
    subtitle: "Sub",
    slug: "hello",
    status: "published",
    publishedAt: new Date("2026-12-01T10:00:00Z"),
    authorId: author.id,
    categoryId: category?.id,
    coverMediaId: MEDIA_ID,
    seoTitle: "Seo",
    content: doc(paragraph("Hello world"), {
      type: "image",
      attrs: { src: `/media/${MEDIA_ID}`, alt: "A cat" },
    }),
  });
  await db()
    .insert(postTags)
    .values({ postId: live.id, tagId: tag?.id ?? "", position: 0 });
  await addPost({ title: "Draft one", slug: "draft-one", status: "draft" });
  await addPost({
    title: "Gone",
    slug: "gone",
    status: "published",
    deletedAt: new Date("2026-12-10T10:00:00Z"),
  });
  await addPost({ title: "About", slug: "about", kind: "page", status: "published" });
  await db()
    .insert(subscribers)
    .values([
      {
        email: "ann@example.test",
        status: "confirmed",
        requestedAt: new Date(),
        confirmedAt: new Date(),
      },
      { email: "bob@example.test", status: "pending", requestedAt: new Date() },
      { email: "cy@example.test", status: "unsubscribed", requestedAt: new Date() },
    ]);
  await saveTopic(
    db(),
    RING,
    owner,
    { name: "Weekly", description: "Once a week", defaultSubscription: "opt_in" },
    "made-up-resend-topic-id",
  );
  return { cookie, live };
}

describe("GET /api/v1/exports/site.zip", () => {
  it("sends one zip with the posts, pages, pictures, subscribers and topics", async () => {
    const { cookie } = await fullSite();
    const res = await download({ cookie });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/zip");
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("content-disposition")).toMatch(
      /^attachment; filename="site-export-\d{4}-\d{2}-\d{2}\.zip"$/,
    );
    const files = readZip(new Uint8Array(await res.arrayBuffer()));
    expect([...files.keys()].sort()).toEqual(
      [
        "README.txt",
        "media.json",
        "media/med_AAAAAAAAAAAAAAAAAAAAAAAA.png",
        "pages/about.json",
        "pages/about.md",
        "posts/draft-one.json",
        "posts/draft-one.md",
        "posts/gone.json",
        "posts/gone.md",
        "posts/hello.json",
        "posts/hello.md",
        "subscribers.csv",
        "topics.json",
      ].sort(),
    );
    expect([...(files.get(`media/${MEDIA_ID}.png`) ?? [])]).toEqual([...PICTURE_BYTES]);
    expect(textOf(files.get("README.txt"))).toContain(
      "4 posts and pages, 1 pictures, 3 subscribers",
    );
  });

  it("writes each post as Markdown with a header, and points pictures at the zip", async () => {
    const { cookie } = await fullSite();
    const files = readZip(new Uint8Array(await (await download({ cookie })).arrayBuffer()));
    const md = textOf(files.get("posts/hello.md"));
    expect(md).toContain('title: "A \\"quoted\\" title"');
    expect(md).toContain('subtitle: "Sub"');
    expect(md).toContain("status: published");
    expect(md).toContain("published_at: 2026-12-01T10:00:00.000Z");
    expect(md).toContain('author: "Example Person"');
    expect(md).toContain('category: "Essays"');
    expect(md).toContain('tags: ["Travel"]');
    expect(md).toContain(`cover: "../media/${MEDIA_ID}.png"`);
    expect(md).toContain('seo_title: "Seo"');
    expect(md).toContain("Hello world");
    expect(md).toContain(`![A cat](../media/${MEDIA_ID}.png)`);
    expect(md).not.toContain("](/media/");
    expect(md.startsWith("---\n")).toBe(true);
  });

  it("keeps the JSON as stored, with every field, and the picture address unchanged", async () => {
    const { cookie, live } = await fullSite();
    const files = readZip(new Uint8Array(await (await download({ cookie })).arrayBuffer()));
    const json = JSON.parse(textOf(files.get("posts/hello.json"))) as Record<string, unknown>;
    expect(json).toMatchObject({
      id: live.id,
      kind: "post",
      slug: "hello",
      status: "published",
      inTrash: false,
      tags: ["Travel"],
      category: "Essays",
      author: "Example Person",
      coverMediaId: MEDIA_ID,
    });
    expect(JSON.stringify(json.content)).toContain(`/media/${MEDIA_ID}`);
    expect((json.content as { type: string }).type).toBe("doc");
  });

  it("includes drafts, pages and trashed posts, and marks them", async () => {
    const { cookie } = await fullSite();
    const files = readZip(new Uint8Array(await (await download({ cookie })).arrayBuffer()));
    expect(textOf(files.get("posts/draft-one.md"))).toContain("status: draft");
    expect(textOf(files.get("posts/gone.md"))).toContain("in_trash: true");
    expect(textOf(files.get("posts/hello.md"))).not.toContain("in_trash");
    expect(textOf(files.get("pages/about.md"))).toContain("kind: page");
    expect(JSON.parse(textOf(files.get("posts/gone.json")))).toMatchObject({ inTrash: true });
  });

  it("has every subscriber of every status, with the email address", async () => {
    const { cookie } = await fullSite();
    const files = readZip(new Uint8Array(await (await download({ cookie })).arrayBuffer()));
    const csv = textOf(files.get("subscribers.csv")).split("\r\n");
    expect(csv[0]).toBe("id,email,status,source,joined_at,confirmed_at,reading_insights");
    const rows = csv.slice(1).filter(Boolean);
    expect(rows).toHaveLength(3);
    for (const [email, status] of [
      ["ann@example.test", "confirmed"],
      ["bob@example.test", "pending"],
      ["cy@example.test", "unsubscribed"],
    ]) {
      expect(rows.some((row) => row.includes(`,${email},${status},`))).toBe(true);
    }
  });

  it("lists topics and pictures without any Resend ID, key or secret", async () => {
    const { cookie } = await fullSite();
    const files = readZip(new Uint8Array(await (await download({ cookie })).arrayBuffer()));
    expect(JSON.parse(textOf(files.get("topics.json")))).toEqual([
      expect.objectContaining({
        name: "Weekly",
        description: "Once a week",
        defaultSubscription: "opt_in",
      }),
    ]);
    expect(JSON.parse(textOf(files.get("media.json")))).toEqual([
      expect.objectContaining({
        id: MEDIA_ID,
        file: `media/${MEDIA_ID}.png`,
        originalName: "my cat.png",
        contentType: "image/png",
        size: PICTURE_BYTES.length,
      }),
    ]);
    for (const [name, data] of files) {
      expect(textOf(data), name).not.toContain("made-up-resend-topic-id");
    }
  });

  it("writes a note for a picture whose file is gone from storage, and goes on", async () => {
    const { cookie } = await fullSite();
    await env.BUCKET.delete(`media/${MEDIA_ID}`);
    const res = await download({ cookie });
    const files = readZip(new Uint8Array(await res.arrayBuffer()));
    expect(files.has(`media/${MEDIA_ID}.png`)).toBe(false);
    expect(textOf(files.get("missing-pictures.txt"))).toContain(MEDIA_ID);
    expect(files.has("posts/hello.md")).toBe(true);
  });

  it("makes a good zip for a new site with nothing in it", async () => {
    const cookie = (await signIn("owner@example.test", "owner")).cookie;
    const files = readZip(new Uint8Array(await (await download({ cookie })).arrayBuffer()));
    expect([...files.keys()].sort()).toEqual(
      ["README.txt", "media.json", "subscribers.csv", "topics.json"].sort(),
    );
    expect(textOf(files.get("subscribers.csv"))).toBe(
      "id,email,status,source,joined_at,confirmed_at,reading_insights\r\n",
    );
  });

  it("reads past the first page of posts, with none lost or repeated", async () => {
    const cookie = (await signIn("owner@example.test", "owner")).cookie;
    const at = Date.now() - 1_000_000;
    for (let start = 0; start < 53; start += 3) {
      await db()
        .insert(posts)
        .values(
          Array.from({ length: Math.min(3, 53 - start) }, (_, i) => ({
            title: `Many ${start + i}`,
            slug: `many-${start + i}`,
            content: doc(paragraph("x")),
            createdByType: "user" as const,
            createdById: owner.id,
            // Some share a time on purpose: the cursor must break ties by ID.
            createdAt: new Date(at + Math.floor((start + i) / 4)),
          })),
        );
    }
    const files = readZip(new Uint8Array(await (await download({ cookie })).arrayBuffer()));
    const mds = [...files.keys()].filter((name) => name.endsWith(".md"));
    expect(mds).toHaveLength(53);
  });

  it("keeps slugs from making unsafe or clashing file names", async () => {
    const cookie = (await signIn("owner@example.test", "owner")).cookie;
    await addPost({ slug: "a/b" });
    await addPost({ slug: "a-b" });
    await addPost({ slug: "../evil" });
    await addPost({ slug: ".hidden" });
    const files = readZip(new Uint8Array(await (await download({ cookie })).arrayBuffer()));
    const mds = [...files.keys()].filter((name) => name.endsWith(".md"));
    expect(mds).toHaveLength(4);
    for (const name of mds) {
      expect(name).toMatch(/^posts\/[A-Za-z0-9._-]+\.md$/);
      expect(name.split("/").slice(1).join("/")).not.toMatch(/^\./);
      expect(name).not.toContain("..");
    }
    // The slug as written stays inside the files.
    const evil = [...files.entries()].find(
      ([name]) => name.endsWith(".json") && textOf(files.get(name)).includes('"slug": "../evil"'),
    );
    expect(evil).toBeDefined();
  });

  it("logs the export with counts only", async () => {
    const { cookie } = await fullSite();
    await (await download({ cookie })).arrayBuffer();
    const [entry] = await db()
      .select()
      .from(activityEntries)
      .where(eq(activityEntries.action, "export.created"));
    expect(JSON.parse(entry?.details ?? "{}")).toEqual({ posts: 4, media: 1, subscribers: 3 });
    expect(entry?.details).not.toMatch(/example\.test|hello|Draft/);
  });

  it("is for the owner only: an editor, a key and a signed-out call are refused", async () => {
    await fullSite();
    const editor = (await signIn("editor2@example.test", "editor")).cookie;
    const key = await createAgentKey(db(), owner, {
      name: "Reader",
      scopes: ["subscribers:read", "posts:read"],
    });
    expect((await download({ cookie: editor })).status).toBe(403);
    expect((await download({ authorization: `Bearer ${key.secret}` })).status).toBe(401);
    expect((await download({})).status).toBe(401);
    const entries = await db()
      .select()
      .from(activityEntries)
      .where(eq(activityEntries.action, "export.created"));
    expect(entries).toHaveLength(0);
  });

  it("says plainly when the site is too big for one zip, and sends nothing", async () => {
    const cookie = (await signIn("owner@example.test", "owner")).cookie;
    await db().insert(media).values({
      filename: "huge.png",
      contentType: "image/png",
      byteSize: 4_300_000_000,
      width: 1,
      height: 1,
      createdByType: "user",
      createdById: owner.id,
    });
    const res = await download({ cookie });
    expect(res.status).toBe(409);
    const body = (await res.json()) as { error: { code: string; message: string } };
    expect(body.error.code).toBe("export_too_large");
    expect(body.error.message).toContain("4 GB");
    const entries = await db()
      .select()
      .from(activityEntries)
      .where(eq(activityEntries.action, "export.created"));
    expect(entries).toHaveLength(0);
  });
});

describe("GET /api/v1/exports/summary", () => {
  const summary = (headers: Record<string, string>) =>
    app.request(`${BASE_URL}/api/v1/exports/summary`, { headers }, testEnv);

  it("says what a zip would hold, and that it fits", async () => {
    const { cookie } = await fullSite();
    const res = await summary({ cookie });
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({
      posts: 4,
      media: 1,
      mediaBytes: PICTURE_BYTES.length,
      subscribers: 3,
      problem: null,
    });
    // Asking for the summary is not an export.
    const entries = await db()
      .select()
      .from(activityEntries)
      .where(eq(activityEntries.action, "export.created"));
    expect(entries).toHaveLength(0);
  });

  it("names the problem when the site is too big for one zip", async () => {
    const cookie = (await signIn("owner@example.test", "owner")).cookie;
    await db().insert(media).values({
      filename: "huge.png",
      contentType: "image/png",
      byteSize: 4_300_000_000,
      width: 1,
      height: 1,
      createdByType: "user",
      createdById: owner.id,
    });
    const body = (await (await summary({ cookie })).json()) as { problem: string | null };
    expect(body.problem).toContain("4 GB");
  });

  it("is for the owner only", async () => {
    const editor = (await signIn("editor2@example.test", "editor")).cookie;
    const key = await createAgentKey(db(), owner, { name: "Reader", scopes: ["posts:read"] });
    expect((await summary({ cookie: editor })).status).toBe(403);
    expect((await summary({ authorization: `Bearer ${key.secret}` })).status).toBe(401);
    expect((await summary({})).status).toBe(401);
  });
});

describe("the order and the paging", () => {
  it("writes tags in the order the writer gave them, not the order of their IDs", async () => {
    const cookie = (await signIn("owner@example.test", "owner")).cookie;
    await db()
      .insert(tags)
      .values([
        { id: "tag_000000000000000000000001", name: "Third", slug: "third" },
        { id: "tag_000000000000000000000002", name: "First", slug: "first" },
        { id: "tag_000000000000000000000003", name: "Second", slug: "second" },
      ]);
    const post = await addPost({ slug: "tagged" });
    await db()
      .insert(postTags)
      .values([
        { postId: post.id, tagId: "tag_000000000000000000000001", position: 2 },
        { postId: post.id, tagId: "tag_000000000000000000000002", position: 0 },
        { postId: post.id, tagId: "tag_000000000000000000000003", position: 1 },
      ]);
    const files = readZip(new Uint8Array(await (await download({ cookie })).arrayBuffer()));
    expect(JSON.parse(textOf(files.get("posts/tagged.json"))).tags).toEqual([
      "First",
      "Second",
      "Third",
    ]);
    expect(textOf(files.get("posts/tagged.md"))).toContain('tags: ["First", "Second", "Third"]');
  });

  it("reads past the first page of pictures, with none lost or repeated", async () => {
    const cookie = (await signIn("owner@example.test", "owner")).cookie;
    const at = new Date(Date.now() - 1_000_000);
    for (let start = 0; start < 503; start += 10) {
      await db()
        .insert(media)
        .values(
          Array.from({ length: Math.min(10, 503 - start) }, (_, i) => ({
            filename: `p${start + i}.png`,
            contentType: "image/png",
            byteSize: 1,
            width: 1,
            height: 1,
            createdByType: "user" as const,
            createdById: owner.id,
            // The same time for all of them: the cursor must break ties by ID.
            createdAt: at,
          })),
        );
    }
    const files = readZip(new Uint8Array(await (await download({ cookie })).arrayBuffer()));
    const list = JSON.parse(textOf(files.get("media.json"))) as { id: string }[];
    expect(list).toHaveLength(503);
    expect(new Set(list.map((item) => item.id)).size).toBe(503);
  });
});

describe("sizeProblem", () => {
  const site = { posts: 0, media: 0, mediaBytes: 0 };

  it("passes a small site", () => {
    expect(sizeProblem(site)).toBeNull();
  });

  it("counts two files for each post, and the files of the zip itself", () => {
    // 4 fixed files, 2 for each post, and a note for missing pictures: 65,535 in all.
    expect(sizeProblem({ ...site, posts: 32_765 })).toBeNull();
    expect(sizeProblem({ ...site, posts: 32_766 })).toContain("65,535 files");
    expect(sizeProblem({ ...site, media: 65_530 })).toBeNull();
    expect(sizeProblem({ ...site, media: 65_531 })).toContain("65,535 files");
  });

  it("leaves room for the text files on top of the pictures", () => {
    const room = ZIP_MAX_BYTES - 64 * 1024 * 1024;
    expect(sizeProblem({ ...site, mediaBytes: room })).toBeNull();
    expect(sizeProblem({ ...site, mediaBytes: room + 1 })).toContain("4 GB");
  });
});

describe("the service layer, called without the routes", () => {
  const editor = { type: "user", id: "usr_00000000000000000000000b", role: "editor" } as const;
  const key = {
    type: "agent_key",
    id: "key_000000000000000000000001",
    scopes: ["subscribers:read", "posts:read"],
  } as const;
  const summary = { posts: 1, media: 1, mediaBytes: 1, subscribers: 1 };

  it("refuses everyone but the owner, for every part of the export", async () => {
    for (const actor of [editor, key, { type: "system" } as const]) {
      await expect(exportSummary(db(), actor)).rejects.toMatchObject({ code: "not_allowed" });
      await expect(exportPosts(db(), actor).next()).rejects.toMatchObject({ code: "not_allowed" });
      await expect(listExportMedia(db(), actor)).rejects.toMatchObject({ code: "not_allowed" });
      await expect(recordSiteExport(db(), actor, summary)).rejects.toMatchObject({
        code: "not_allowed",
      });
    }
    await expect(exportSummary(db(), owner)).resolves.toMatchObject({ posts: 0 });
  });
});
