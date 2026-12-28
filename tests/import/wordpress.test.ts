import { env } from "cloudflare:test";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../../apps/worker/src/app";
import { withOldLinks } from "../../apps/worker/src/old-links";
import { resetDatabase } from "../../apps/worker/test/migrate";
import { createAuth } from "../../packages/auth/src/index";
import { ApiProblem } from "../../packages/dashboard/src/lib/settings-api";
import {
  importWordpressPosts,
  type WordpressPostToSend,
  wordpressSummary,
} from "../../packages/dashboard/src/lib/wordpress-import";
import {
  categories,
  createDb,
  eq,
  media,
  postRedirects,
  posts,
  subscribers,
  user,
} from "../../packages/db/src/index";
import { createTestOutbox } from "../../packages/email/src/index";
import { listWordpress } from "../../packages/importers/src/index";
import fixture from "../fixtures/wordpress-example.xml?raw";

// The WordPress export in tests/fixtures is made up. The test runs the same steps as the dashboard:
// read the file, then send each post to the server, which cleans it and saves a draft.

const BASE_URL = "http://localhost:8787";
const AUTH_SECRET = "made-up-test-secret-that-is-long-enough-123456";
const MASTER_KEY = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
const testEnv = {
  ...env,
  ENV: "test",
  SITE_URL: BASE_URL,
  BETTER_AUTH_SECRET: AUTH_SECRET,
  MASTER_KEY,
} as unknown as Env;
const db = () => createDb(env.DB);

const be32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const PNG = new Uint8Array([
  0x89,
  0x50,
  0x4e,
  0x47,
  0x0d,
  0x0a,
  0x1a,
  0x0a,
  ...be32(13),
  73,
  72,
  68,
  82,
  ...be32(1456),
  ...be32(728),
  8,
  6,
  0,
  0,
  0,
]);
const PICTURE = "https://blog.example.org/wp-content/uploads/2019/03/example-one.png";
const file = () => new Blob([fixture]);

async function signIn() {
  await db().insert(user).values({
    name: "Example Owner",
    email: "owner@example.test",
    emailVerified: true,
    role: "owner",
  });
  const outbox = createTestOutbox({ ENV: "test" });
  const auth = createAuth({ db: db(), email: outbox, secret: AUTH_SECRET, baseURL: BASE_URL });
  const headers = new Headers({ origin: BASE_URL, host: "localhost:8787" });
  await auth.api.signInMagicLink({ body: { email: "owner@example.test" }, headers });
  const url = outbox.messages.at(-1)?.text.match(/https?:\/\/\S+/)?.[0] ?? "";
  const token = new URL(url || BASE_URL).searchParams.get("token") ?? "";
  const response = await auth.api.magicLinkVerify({ query: { token }, headers, asResponse: true });
  return response.headers
    .getSetCookie()
    .map((line) => line.split(";")[0])
    .filter((pair) => pair?.includes("session_token"))
    .join("; ");
}

beforeEach(async () => {
  await resetDatabase();
  const listed = await env.BUCKET.list({ prefix: "media/" });
  if (listed.objects.length > 0) await env.BUCKET.delete(listed.objects.map((item) => item.key));
});

/** The way the dashboard sends a post: a call to the site, with the owner's session. */
function sender(app: ReturnType<typeof createApp>, cookie: string) {
  return async (body: WordpressPostToSend) => {
    const res = await app.request(
      `${BASE_URL}/api/v1/imports/wordpress/posts`,
      {
        method: "POST",
        headers: { cookie, "content-type": "application/json", origin: BASE_URL },
        body: JSON.stringify(body),
      },
      testEnv,
    );
    const json = (await res.json()) as {
      data?: Awaited<ReturnType<ReturnType<typeof sender>>>;
      error?: { code: string; message: string };
    };
    if (!res.ok || !json.data) {
      throw new ApiProblem(json.error?.code ?? "x", json.error?.message ?? "failed", null);
    }
    return json.data;
  };
}

describe("a WordPress export", () => {
  it("lists the posts and says what it leaves out", async () => {
    const found = await listWordpress(file());
    expect(found.site).toMatchObject({ host: "blog.example.org", url: "https://blog.example.org" });
    expect(found.posts.map((post) => post.sourceId)).toEqual(["101", "102", "103", "104"]);
    expect(found.posts.map((post) => post.type)).toEqual(["post", "post", "post", "page"]);
    expect(found.skipped.map((item) => item.title)).toEqual(["Deleted note"]);
  });

  it("comes in as drafts, with pictures, tags, a category and the old addresses", async () => {
    const asked: string[] = [];
    const app = createApp({
      importFetch: (async (url: string) => {
        asked.push(url);
        return url === PICTURE ? new Response(PNG) : new Response("no", { status: 404 });
      }) as unknown as typeof fetch,
    });
    const cookie = await signIn();
    const found = await listWordpress(file());
    const result = await importWordpressPosts(
      file(),
      found.site.url,
      sender(app, cookie),
      () => {},
    );
    expect(result.stopped).toBe("none");
    expect(wordpressSummary(result.outcomes)).toBe("3 posts and 1 page added as drafts.");
    expect(asked.sort()).toEqual([
      PICTURE,
      "https://blog.example.org/wp-content/uploads/2020/06/missing.png",
    ]);
    // One picture came across, one was gone from the old site.
    expect(result.outcomes.map((item) => item.pictures.copied + item.pictures.failed)).toEqual([
      1, 1, 0, 0,
    ]);

    const saved = await db().select().from(posts).orderBy(posts.title);
    expect(saved.map((post) => [post.title, post.slug, post.status, post.publishedAt])).toEqual([
      ["About", "about", "draft", null],
      ["An idea for later", "an-idea-for-later", "draft", null],
      ["Block editor post", "block-editor-post", "draft", null],
      ["The first letter", "the-first-letter", "draft", null],
    ]);
    expect(saved.map((post) => [post.slug, post.kind])).toEqual([
      ["about", "page"],
      ["an-idea-for-later", "post"],
      ["block-editor-post", "post"],
      ["the-first-letter", "post"],
    ]);
    const first = saved.find((post) => post.slug === "the-first-letter");
    const text = String(first?.content);
    expect(text).toContain("Welcome to my notebook.");
    expect(text).toContain("Thanks for reading & see you soon.");
    expect(text).not.toContain("wp-content");
    expect(text).toMatch(/\/media\/med_[0-9A-Za-z]{24}/);
    expect(await db().select().from(media)).toHaveLength(1);
    const [category] = await db().select().from(categories);
    expect(category?.name).toBe("Essays");
    expect(first?.categoryId).toBe(category?.id);

    const redirects = await db().select().from(postRedirects).orderBy(postRedirects.oldPath);
    expect(redirects.map((row) => row.oldPath)).toEqual([
      "/2019/03/the-first-letter",
      "/2020/06/block-editor-post",
    ]);
    expect(await db().select().from(subscribers)).toEqual([]);
  });

  it("sends the old address to the new post once it is published, and not before", async () => {
    const app = createApp({
      importFetch: (async () => new Response(PNG)) as unknown as typeof fetch,
    });
    const cookie = await signIn();
    await importWordpressPosts(file(), "https://blog.example.org", sender(app, cookie), () => {});
    const site = withOldLinks(async () => new Response("not found", { status: 404 }));
    const ask = (path: string) =>
      site(new Request(`https://news.example.test${path}`), testEnv, {} as ExecutionContext);
    expect((await ask("/2019/03/the-first-letter/")).status).toBe(404);
    await db()
      .update(posts)
      .set({ status: "published", publishedAt: new Date() })
      .where(eq(posts.slug, "the-first-letter"));
    const moved = await ask("/2019/03/the-first-letter/");
    expect(moved.status).toBe(301);
    expect(moved.headers.get("location")).toBe("/the-first-letter");
    expect((await ask("/2020/06/block-editor-post/")).status).toBe(404);
  });

  it("can be run again with no copies", async () => {
    const app = createApp({
      importFetch: (async () => new Response(PNG)) as unknown as typeof fetch,
    });
    const cookie = await signIn();
    await importWordpressPosts(file(), "https://blog.example.org", sender(app, cookie), () => {});
    const pictures = (await db().select().from(media)).length;
    const again = await importWordpressPosts(
      file(),
      "https://blog.example.org",
      sender(app, cookie),
      () => {},
    );
    expect(again.outcomes.map((item) => item.status)).toEqual([
      "already",
      "already",
      "already",
      "already",
    ]);
    expect(await db().select().from(posts)).toHaveLength(4);
    expect(await db().select().from(media)).toHaveLength(pictures);
    expect(pictures).toBe(2);
  });
});
