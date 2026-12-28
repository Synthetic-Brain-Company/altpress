import { env } from "cloudflare:test";
import { createAuth } from "@altpress/auth";
import { getPublishedPost, listPublishedPosts } from "@altpress/core";
import { categories, createDb, eq, postRedirects, posts, postTags, user } from "@altpress/db";
import { createTestOutbox } from "@altpress/email";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app";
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

const SITE = "https://blog.example.org";

function fakeFetch(
  answer: (url: string) => Response = () => new Response(new Uint8Array([1, 2, 3])),
) {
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

type Answer = { data: { postId: string; redirect: string | null; created: boolean } };

const page = (extra: Record<string, unknown> = {}) =>
  post({
    type: "page",
    sourceId: "20",
    title: "About",
    slug: "about",
    path: "/about/",
    html: "<p>About us</p>",
    ...extra,
  });

beforeEach(async () => {
  await resetDatabase();
});

describe("POST /api/v1/imports/wordpress/posts with a page", () => {
  it("brings a page in as a draft page, with its old address and without tags or category", async () => {
    const app = createApp({ importFetch: asFetch(fakeFetch()) });
    const cookie = await signIn("owner@example.test", "owner");
    const res = await send(app, page(), { cookie });
    expect(res.status).toBe(201);
    const body = (await res.json()) as Answer;
    expect(body.data).toMatchObject({ created: true, redirect: null });
    const [saved] = await db().select().from(posts).where(eq(posts.id, body.data.postId));
    expect(saved).toMatchObject({
      kind: "page",
      title: "About",
      slug: "about",
      status: "draft",
      publishedAt: null,
      categoryId: null,
      idempotencyKey: "wordpress:blog.example.org:20",
    });
    expect(await db().select().from(postTags)).toHaveLength(0);
    expect(await db().select().from(categories)).toHaveLength(0);
  });

  it("keeps the old address of a page when it differs from the new one", async () => {
    const app = createApp({ importFetch: asFetch(fakeFetch()) });
    const cookie = await signIn("owner@example.test", "owner");
    const res = await send(app, page({ path: "/company/about/" }), { cookie });
    const body = (await res.json()) as Answer;
    expect(body.data.redirect).toBe("/company/about");
    const [kept] = await db().select().from(postRedirects);
    expect(kept).toMatchObject({ oldPath: "/company/about", postId: body.data.postId });
  });

  it("is a post when the type is left out, and a second run adds nothing", async () => {
    const app = createApp({ importFetch: asFetch(fakeFetch()) });
    const cookie = await signIn("owner@example.test", "owner");
    const first = (await (await send(app, post(), { cookie })).json()) as Answer;
    const [asPost] = await db().select().from(posts).where(eq(posts.id, first.data.postId));
    expect(asPost?.kind).toBe("post");
    const one = (await (await send(app, page(), { cookie })).json()) as Answer;
    const again = await send(app, page(), { cookie });
    expect(again.status).toBe(200);
    expect(((await again.json()) as Answer).data).toMatchObject({
      created: false,
      postId: one.data.postId,
    });
    expect(await db().select().from(posts)).toHaveLength(2);
  });

  it("refuses a type that is not post or page", async () => {
    const app = createApp({ importFetch: asFetch(fakeFetch()) });
    const cookie = await signIn("owner@example.test", "owner");
    const res = await send(app, page({ type: "product" }), { cookie });
    expect(res.status).toBe(400);
    expect(await db().select().from(posts)).toHaveLength(0);
  });

  it("serves a published page at its address, and keeps it out of the post lists", async () => {
    const app = createApp({ importFetch: asFetch(fakeFetch()) });
    const cookie = await signIn("owner@example.test", "owner");
    const { data } = (await (await send(app, page(), { cookie })).json()) as Answer;
    await db()
      .update(posts)
      .set({ status: "published", publishedAt: new Date() })
      .where(eq(posts.id, data.postId));
    expect((await getPublishedPost(db(), "about"))?.title).toBe("About");
    expect((await listPublishedPosts(db())).items).toEqual([]);
  });
});
