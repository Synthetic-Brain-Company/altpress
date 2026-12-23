import { env } from "cloudflare:test";
import { createAuth } from "@altpress/auth";
import { createAgentKey } from "@altpress/core";
import {
  categories,
  createDb,
  eq,
  media,
  postRedirects,
  posts,
  postTags,
  tags,
  user,
} from "@altpress/db";
import { createTestOutbox } from "@altpress/email";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app";
import { fetchPicture, sitePictureSource } from "../src/import-pictures";
import { resetDatabase } from "./migrate";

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
const png = () =>
  new Uint8Array([
    0x89,
    0x50,
    0x4e,
    0x47,
    0x0d,
    0x0a,
    0x1a,
    0x0a,
    ...be32(13),
    ...[..."IHDR"].map((char) => char.charCodeAt(0)),
    ...be32(40),
    ...be32(30),
    8,
    6,
    0,
    0,
    0,
  ]);

const SITE = "https://blog.example.org";
const PICTURE = `${SITE}/wp-content/uploads/2020/05/cat.png`;

function fakeFetch(answer: (url: string) => Response = () => new Response(png())) {
  return vi.fn(async (input: RequestInfo | URL) => answer(String(input)));
}
const asFetch = (fn: ReturnType<typeof fakeFetch>) => fn as unknown as typeof fetch;

async function signIn(email: string, role: "owner" | "editor") {
  await db().insert(user).values({ name: "Example Person", email, emailVerified: true, role });
  const outbox = createTestOutbox({ ENV: "test" });
  const auth = createAuth({ db: db(), email: outbox, secret: AUTH_SECRET, baseURL: BASE_URL });
  const headers = new Headers({ origin: BASE_URL, host: "localhost:8787" });
  await auth.api.signInMagicLink({ body: { email }, headers });
  const url = outbox.messages.at(-1)?.text.match(/https?:\/\/\S+/)?.[0] ?? "";
  const token = new URL(url || BASE_URL).searchParams.get("token") ?? "";
  const response = await auth.api.magicLinkVerify({ query: { token }, headers, asResponse: true });
  return response.headers
    .getSetCookie()
    .map((line) => line.split(";")[0])
    .filter((pair) => pair?.includes("session_token"))
    .join("; ");
}

function send(app: ReturnType<typeof createApp>, body: unknown, headers: Record<string, string>) {
  return app.request(
    `${BASE_URL}/api/v1/imports/wordpress/posts`,
    {
      method: "POST",
      headers: { ...headers, "content-type": "application/json", origin: BASE_URL },
      body: typeof body === "string" ? body : JSON.stringify(body),
    },
    testEnv,
  );
}

const post = (extra: Record<string, unknown> = {}) => ({
  siteUrl: SITE,
  sourceId: "10",
  title: "A post from WordPress",
  slug: "a-post",
  path: "/2020/05/a-post/",
  tags: ["Alpha", "Beta"],
  category: "News",
  html: `<p>Hello</p><img src="/wp-content/uploads/2020/05/cat.png" alt="A cat"><p>Bye</p>`,
  ...extra,
});

type Answer = {
  data: {
    postId: string;
    redirect: string | null;
    created: boolean;
    pictures: Record<string, number>;
  };
};

beforeEach(async () => {
  await resetDatabase();
  const listed = await env.BUCKET.list({ prefix: "media/" });
  if (listed.objects.length > 0) await env.BUCKET.delete(listed.objects.map((item) => item.key));
});

describe("sitePictureSource", () => {
  const source = sitePictureSource(SITE);

  it("accepts the site's own host, with or without www, and reads a relative address", () => {
    expect(source?.("/wp-content/a.png")?.toString()).toBe(`${SITE}/wp-content/a.png`);
    expect(source?.("a.png")?.toString()).toBe(`${SITE}/a.png`);
    expect(source?.("//blog.example.org/a.png")?.toString()).toBe(`${SITE}/a.png`);
    expect(source?.("http://blog.example.org/a.png")?.toString()).toBe(`${SITE}/a.png`);
    expect(source?.("https://BLOG.example.org/a.png")?.toString()).toBe(`${SITE}/a.png`);
    expect(
      sitePictureSource("https://www.example.org")?.("https://example.org/a.png"),
    ).not.toBeNull();
    expect(
      sitePictureSource("https://example.org")?.("https://www.example.org/a.png"),
    ).not.toBeNull();
  });

  it("refuses every other host, port, password and scheme", () => {
    for (const url of [
      "https://evil.test/a.png",
      "https://blog.example.org.evil.test/a.png",
      "https://other.example.org/a.png",
      "https://example.org/a.png",
      "https://user:pass@blog.example.org/a.png",
      "https://blog.example.org:8443/a.png",
      "ftp://blog.example.org/a.png",
      "javascript:alert(1)",
      "https://127.0.0.1/a.png",
      "//evil.test/a.png",
    ]) {
      expect(source?.(url), url).toBeNull();
    }
  });

  it("is not made for a site address that cannot be trusted", () => {
    for (const url of [
      "",
      "not a url",
      "ftp://blog.example.org",
      "http://localhost",
      "http://127.0.0.1",
      "http://10.0.0.5/",
      "http://[::1]/",
      "file:///etc/passwd",
    ]) {
      expect(sitePictureSource(url), url).toBeNull();
    }
  });

  it("works with fetchPicture, and refuses a redirect to another host", async () => {
    const good = fakeFetch();
    expect(
      (await fetchPicture("/a.png", 10_000, asFetch(good), source ?? undefined))?.filename,
    ).toBe("a.png");
    expect(good).toHaveBeenCalledWith(`${SITE}/a.png`, expect.anything());
    const away = fakeFetch(
      () => new Response(null, { status: 302, headers: { location: "https://evil.test/a.png" } }),
    );
    expect(await fetchPicture("/a.png", 10_000, asFetch(away), source ?? undefined)).toBeNull();
    expect(away).toHaveBeenCalledTimes(1);
    const none = fakeFetch();
    expect(
      await fetchPicture("https://evil.test/a.png", 10_000, asFetch(none), source ?? undefined),
    ).toBeNull();
    expect(none).not.toHaveBeenCalled();
  });
});

describe("POST /api/v1/imports/wordpress/posts", () => {
  it("brings a post in as a draft with its picture, tags, category and old address", async () => {
    const fetchFn = fakeFetch();
    const app = createApp({ importFetch: asFetch(fetchFn) });
    const cookie = await signIn("owner@example.test", "owner");
    const res = await send(app, post(), { cookie });
    expect(res.status).toBe(201);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = (await res.json()) as Answer;
    expect(body.data).toMatchObject({
      created: true,
      redirect: "/2020/05/a-post",
      pictures: { copied: 1, failed: 0, skipped: 0 },
    });
    expect(fetchFn).toHaveBeenCalledWith(PICTURE, expect.anything());

    const [saved] = await db().select().from(posts).where(eq(posts.id, body.data.postId));
    expect(saved).toMatchObject({
      title: "A post from WordPress",
      slug: "a-post",
      status: "draft",
      publishedAt: null,
      scheduledAt: null,
      delivery: "none",
      idempotencyKey: "wordpress:blog.example.org:10",
    });
    expect(JSON.stringify(saved?.content)).not.toContain("wp-content");
    expect(String(saved?.content)).toMatch(/\/media\/med_[0-9A-Za-z]{24}/);
    expect(await db().select().from(media)).toHaveLength(1);

    const attached = await db()
      .select({ name: tags.name })
      .from(postTags)
      .innerJoin(tags, eq(tags.id, postTags.tagId))
      .where(eq(postTags.postId, body.data.postId));
    expect(attached.map((tag) => tag.name).sort()).toEqual(["Alpha", "Beta"]);
    const [category] = await db().select().from(categories);
    expect(category?.name).toBe("News");
    expect(saved?.categoryId).toBe(category?.id);
    const [kept] = await db().select().from(postRedirects);
    expect(kept).toMatchObject({ oldPath: "/2020/05/a-post", postId: body.data.postId });
  });

  it("does nothing the second time, and gives the redirect back if it is missing", async () => {
    const fetchFn = fakeFetch();
    const app = createApp({ importFetch: asFetch(fetchFn) });
    const cookie = await signIn("owner@example.test", "owner");
    await send(app, post(), { cookie });
    await db().delete(postRedirects);
    const res = await send(app, post(), { cookie });
    expect(res.status).toBe(200);
    expect(((await res.json()) as Answer).data).toMatchObject({
      created: false,
      redirect: "/2020/05/a-post",
    });
    expect(await db().select().from(posts)).toHaveLength(1);
    expect(await db().select().from(postRedirects)).toHaveLength(1);
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it("keeps posts of two sites apart even when their IDs are the same", async () => {
    const app = createApp({ importFetch: asFetch(fakeFetch()) });
    const cookie = await signIn("owner@example.test", "owner");
    await send(app, post(), { cookie });
    const res = await send(app, post({ siteUrl: "https://other.example.net", slug: "a-post" }), {
      cookie,
    });
    expect(res.status).toBe(201);
    expect(await db().select().from(posts)).toHaveLength(2);
  });

  it("leaves out a picture from another host, and a tag or category that is not usable", async () => {
    const fetchFn = fakeFetch();
    const app = createApp({ importFetch: asFetch(fetchFn) });
    const cookie = await signIn("owner@example.test", "owner");
    const res = await send(
      app,
      post({
        html: '<p>x</p><img src="https://evil.test/a.png"><img src="/ok.png">',
        tags: ["", "!!!", "a".repeat(41), "One", "Two", "Three", "Four", "Five", "Six"],
        category: "***",
      }),
      { cookie },
    );
    const body = (await res.json()) as Answer;
    expect(body.data.pictures).toEqual({ copied: 1, failed: 1, skipped: 0 });
    expect(fetchFn).toHaveBeenCalledTimes(1);
    const attached = await db()
      .select({ name: tags.name })
      .from(postTags)
      .innerJoin(tags, eq(tags.id, postTags.tagId))
      .where(eq(postTags.postId, body.data.postId));
    expect(attached.map((tag) => tag.name).sort()).toEqual(["Five", "Four", "One", "Three", "Two"]);
    expect(await db().select().from(categories)).toHaveLength(0);
  });

  it("makes no redirect for an empty, unusable or same path", async () => {
    const app = createApp({ importFetch: asFetch(fakeFetch()) });
    const cookie = await signIn("owner@example.test", "owner");
    const cases = [
      ["", "one"],
      ["/", "two"],
      ["a-post", "three"],
      ["/a b/", "four"],
      ["/x?y=1", "five"],
      ["/six", "six"],
      ["/seven/", "seven"],
    ] as const;
    for (const [path, slug] of cases) {
      const res = await send(app, post({ sourceId: slug, slug, path }), { cookie });
      expect(res.status, path).toBe(201);
      expect(((await res.json()) as Answer).data.redirect, path).toBeNull();
    }
    expect(await db().select().from(postRedirects)).toHaveLength(0);
  });

  it("refuses a bad body, a site that cannot be used, a big post and extra fields", async () => {
    const app = createApp({ importFetch: asFetch(fakeFetch()) });
    const cookie = await signIn("owner@example.test", "owner");
    for (const bad of [
      "{",
      {},
      post({ sourceId: "" }),
      post({ extra: 1 }),
      post({ html: "a".repeat(2_000_001) }),
      post({ tags: "Alpha" }),
      post({ siteUrl: "http://127.0.0.1" }),
      post({ siteUrl: "nonsense" }),
    ]) {
      const res = await send(app, bad, { cookie });
      expect(res.status).toBe(400);
      expect(((await res.json()) as { error: { code: string } }).error.code).toBe("invalid_input");
    }
    expect(await db().select().from(posts)).toHaveLength(0);
  });

  it("is for the owner only", async () => {
    const app = createApp({ importFetch: asFetch(fakeFetch()) });
    expect((await send(app, post(), {})).status).toBe(401);
    const editor = await signIn("editor@example.test", "editor");
    expect((await send(app, post(), { cookie: editor })).status).toBe(403);
    const key = await createAgentKey(
      db(),
      { type: "user", id: "usr_00000000000000000000000a", role: "owner" },
      { name: "Key", scopes: ["drafts:write"] },
    );
    expect((await send(app, post(), { authorization: `Bearer ${key.secret}` })).status).toBe(401);
    expect(await db().select().from(posts)).toHaveLength(0);
  });
});
