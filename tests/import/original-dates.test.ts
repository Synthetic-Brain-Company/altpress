import { env } from "cloudflare:test";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../../apps/worker/src/app";
import { resetDatabase } from "../../apps/worker/test/migrate";
import { createAuth } from "../../packages/auth/src/index";
import { publishPost } from "../../packages/core/src/index";
import { ApiProblem } from "../../packages/dashboard/src/lib/settings-api";
import { importPosts } from "../../packages/dashboard/src/lib/substack-import";
import { importWordpressPosts } from "../../packages/dashboard/src/lib/wordpress-import";
import { createDb, posts, user } from "../../packages/db/src/index";
import { createTestOutbox } from "../../packages/email/src/index";
import { listSubstackPosts } from "../../packages/importers/src/index";
import substackFixture from "../fixtures/substack-example.zip.b64?raw";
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
const _PICTURE = "https://blog.example.org/wp-content/uploads/2019/03/example-one.png";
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

const substackZip = () => {
  const text = atob(substackFixture.trim());
  return new Blob([Uint8Array.from(text, (char) => char.charCodeAt(0))]);
};
const owner = { type: "user", id: "usr_00000000000000000000000a", role: "owner" } as const;

/** The way the dashboard sends a post: a call to the site, with the owner's session. */
function send(app: ReturnType<typeof createApp>, cookie: string, path: string) {
  return async (body: unknown) => {
    const res = await app.request(
      `${BASE_URL}/api/v1/imports/${path}/posts`,
      {
        method: "POST",
        headers: { cookie, "content-type": "application/json", origin: BASE_URL },
        body: JSON.stringify(body),
      },
      testEnv,
    );
    const json = (await res.json()) as { data?: never; error?: { code: string; message: string } };
    if (!res.ok || !json.data) {
      throw new ApiProblem(json.error?.code ?? "x", json.error?.message ?? "failed", null);
    }
    return json.data;
  };
}

async function publishAll() {
  for (const row of await db().select().from(posts)) await publishPost(db(), owner, row.id);
}
const dates = async () =>
  Object.fromEntries(
    (await db().select().from(posts)).map((row) => [row.slug, row.publishedAt?.toISOString()]),
  );
const PICTURES = { importFetch: (async () => new Response(PNG)) as unknown as typeof fetch };

describe("original dates", () => {
  it("a WordPress post keeps its old date when it is published", async () => {
    const app = createApp(PICTURES);
    const cookie = await signIn();
    await importWordpressPosts(
      file(),
      "https://blog.example.org",
      send(app, cookie, "wordpress"),
      () => {},
    );
    const before = Date.now();
    await publishAll();
    const got = await dates();
    expect(got["the-first-letter"]).toBe("2019-03-01T08:00:00.000Z");
    expect(got["block-editor-post"]).toBe("2020-06-10T09:30:00.000Z");
    // The draft had no date on WordPress, so it gets today.
    expect(new Date(got["an-idea-for-later"] ?? 0).getTime()).toBeGreaterThanOrEqual(before);
  });

  it("a Substack post keeps its old date when it is published", async () => {
    const app = createApp(PICTURES);
    const cookie = await signIn();
    const found = await listSubstackPosts(substackZip());
    await importPosts(found.posts, found.html, send(app, cookie, "substack"), () => {});
    const before = Date.now();
    await publishAll();
    const got = await dates();
    expect(got["the-first-letter"]).toBe("2026-03-02T09:00:00.000Z");
    const undated = found.posts.find((post) => post.date === null);
    expect(undated).toBeDefined();
    expect(new Date(got["idea-draft"] ?? 0).getTime()).toBeGreaterThanOrEqual(before);
    for (const post of found.posts.filter((item) => item.date)) {
      expect(got[post.slug], post.slug).toBe(post.date);
    }
  });

  it("gives the date to Substack posts that an earlier import made without one", async () => {
    const app = createApp(PICTURES);
    const cookie = await signIn();
    const found = await listSubstackPosts(substackZip());
    await importPosts(found.posts, found.html, send(app, cookie, "substack"), () => {});
    await db().update(posts).set({ originalPublishedAt: null });
    const again = await importPosts(
      found.posts,
      found.html,
      send(app, cookie, "substack"),
      () => {},
    );
    expect(again.outcomes.every((item) => item.status === "already")).toBe(true);
    await publishAll();
    expect((await dates())["the-first-letter"]).toBe("2026-03-02T09:00:00.000Z");
  });

  it("gives the date to posts that an earlier import made without one", async () => {
    const app = createApp(PICTURES);
    const cookie = await signIn();
    await importWordpressPosts(
      file(),
      "https://blog.example.org",
      send(app, cookie, "wordpress"),
      () => {},
    );
    await db().update(posts).set({ originalPublishedAt: null });
    const again = await importWordpressPosts(
      file(),
      "https://blog.example.org",
      send(app, cookie, "wordpress"),
      () => {},
    );
    expect(again.outcomes.map((item) => item.status)).toEqual([
      "already",
      "already",
      "already",
      "already",
    ]);
    await publishAll();
    expect((await dates())["the-first-letter"]).toBe("2019-03-01T08:00:00.000Z");
  });
});
