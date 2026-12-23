import { env } from "cloudflare:test";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../../apps/worker/src/app";
import { withOldLinks } from "../../apps/worker/src/old-links";
import { resetDatabase } from "../../apps/worker/test/migrate";
import { createAuth } from "../../packages/auth/src/index";
import { ApiProblem } from "../../packages/dashboard/src/lib/settings-api";
import { importPosts, outcomeSummary } from "../../packages/dashboard/src/lib/substack-import";
import { createDb, eq, media, posts, subscribers, user } from "../../packages/db/src/index";
import { createTestOutbox } from "../../packages/email/src/index";
import { listSubstackPosts } from "../../packages/importers/src/index";
import fixture from "../fixtures/substack-example.zip.b64?raw";

// The Substack export in tests/fixtures is made up. The test runs the same steps as the dashboard:
// read the zip, then send each post to the server, which cleans it and saves a draft.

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

const ORIGINAL = "https://substack-post-media.s3.amazonaws.com/public/images/example-one.png";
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

function zipFile(): Blob {
  const text = atob(fixture.trim());
  return new Blob([Uint8Array.from(text, (char) => char.charCodeAt(0))]);
}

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
  return async (body: Parameters<Parameters<typeof importPosts>[2]>[0]) => {
    const res = await app.request(
      `${BASE_URL}/api/v1/imports/substack/posts`,
      {
        method: "POST",
        headers: { cookie, "content-type": "application/json", origin: BASE_URL },
        body: JSON.stringify(body),
      },
      testEnv,
    );
    const json = (await res.json()) as {
      data?: Awaited<ReturnType<Parameters<typeof importPosts>[2]>>;
      error?: { code: string; message: string; field: string | null };
    };
    if (!res.ok || !json.data) {
      throw new ApiProblem(json.error?.code ?? "x", json.error?.message ?? "failed", null);
    }
    return json.data;
  };
}

describe("a Substack export", () => {
  it("lists the posts in the zip and says which it leaves out", async () => {
    const found = await listSubstackPosts(zipFile());
    expect(found.posts.map((post) => post.sourceId)).toEqual([
      "101.the-first-letter",
      "102.members-only-notes",
      "103.idea-draft",
      "105.listen-up",
    ]);
    expect(found.skipped).toEqual([
      { title: "A quick note", reason: "It is a thread, not a post." },
      { title: "File went missing", reason: "Its file is not in the zip." },
    ]);
    expect(found.posts[0]).toMatchObject({
      title: "The first letter, with a comma",
      audience: "everyone",
      date: "2026-03-02T09:00:00.000Z",
    });
    expect(found.posts[1]?.audience).toBe("only_paid");
    expect(found.posts[2]).toMatchObject({ isPublished: false, date: null });
  });

  it("imports every post as a draft with its picture, and the subscribers stay out", async () => {
    const fetchFn = vi.fn(async () => new Response(PNG));
    const app = createApp({ importFetch: fetchFn as unknown as typeof fetch });
    const cookie = await signIn();
    const found = await listSubstackPosts(zipFile());
    const done: string[] = [];
    const { outcomes, stopped } = await importPosts(
      found.posts,
      found.html,
      sender(app, cookie),
      (count, outcome) => done.push(`${count}:${outcome.status}`),
    );
    expect(stopped).toBe("none");
    expect(done).toEqual(["1:added", "2:added", "3:added", "4:added"]);
    expect(outcomeSummary(outcomes)).toBe("4 posts added as drafts.");

    // The picture is fetched once, from the original, not the resized wrapper.
    expect(fetchFn.mock.calls.map((call) => String(call[0]))).toEqual([ORIGINAL]);

    const rows = await db().select().from(posts);
    expect(rows.map((row) => row.slug).sort()).toEqual([
      "idea-draft",
      "listen-up",
      "members-only-notes",
      "the-first-letter",
    ]);
    // Even a post that was published on Substack waits as a draft.
    expect(rows.every((row) => row.status === "draft" && row.delivery === "none")).toBe(true);
    expect(rows.every((row) => row.publishedAt === null)).toBe(true);

    const first = rows.find((row) => row.slug === "the-first-letter");
    expect(first?.title).toBe("The first letter, with a comma");
    expect(first?.subtitle).toBe("A short start");
    const [file] = await db().select().from(media);
    const doc = JSON.parse(first?.content ?? "{}") as { content: Record<string, unknown>[] };
    expect(doc.content).toEqual([
      { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Why I started" }] },
      {
        type: "paragraph",
        content: [
          { type: "text", text: "Hello & welcome. This is the " },
          { type: "text", text: "first", marks: [{ type: "bold" }] },
          { type: "text", text: " letter, with " },
          { type: "text", text: "some", marks: [{ type: "italic" }] },
          { type: "text", text: " style and a " },
          {
            type: "text",
            text: "link",
            marks: [{ type: "link", attrs: { href: "https://example.org/about" } }],
          },
          { type: "text", text: "." },
        ],
      },
      {
        type: "image",
        attrs: { src: `/media/${file?.id}`, alt: "A made-up picture", width: 1456, height: 728 },
      },
      { type: "paragraph", content: [{ type: "text", text: "A made-up caption" }] },
      {
        type: "bulletList",
        content: [
          {
            type: "listItem",
            content: [{ type: "paragraph", content: [{ type: "text", text: "First point" }] }],
          },
          {
            type: "listItem",
            content: [{ type: "paragraph", content: [{ type: "text", text: "Second point" }] }],
          },
        ],
      },
      {
        type: "blockquote",
        content: [
          { type: "paragraph", content: [{ type: "text", text: "A quote worth keeping." }] },
        ],
      },
      { type: "paragraph", content: [{ type: "text", text: "See you next week." }] },
    ]);

    // The paid post keeps its words after the paywall marker, and the unsafe link loses its address.
    const paid = rows.find((row) => row.slug === "members-only-notes");
    const paidText = paid?.content ?? "";
    expect(paidText).toContain("The part behind the paywall.");
    expect(paidText).toContain("An unsafe link");
    expect(paidText).not.toContain("javascript");

    // Nothing from outside the posts came in: no subscribers, and no address from the list file.
    expect(await db().select().from(subscribers)).toHaveLength(0);
    expect(JSON.stringify(rows)).not.toContain("example.com");
    expect(JSON.stringify(rows)).not.toContain("Subscribe to");
    expect(JSON.stringify(rows)).not.toContain("alert(");
  });

  it("sends the old /p/ address to the new post once it is published, and not before", async () => {
    const app = createApp({
      importFetch: (async () => new Response(PNG)) as unknown as typeof fetch,
    });
    const cookie = await signIn();
    const found = await listSubstackPosts(zipFile());
    await importPosts(found.posts, found.html, sender(app, cookie), () => {});
    const site = withOldLinks(async () => new Response("not found", { status: 404 }));
    const ask = (path: string) =>
      site(new Request(`https://news.example.test${path}`), testEnv, {} as ExecutionContext);

    // A draft is "not found", so nobody can learn that it exists.
    expect((await ask("/p/the-first-letter")).status).toBe(404);

    await db()
      .update(posts)
      .set({ status: "published", publishedAt: new Date() })
      .where(eq(posts.slug, "the-first-letter"));
    const moved = await ask("/p/the-first-letter");
    expect(moved.status).toBe(301);
    expect(moved.headers.get("location")).toBe("/the-first-letter");
    expect((await ask("/p/the-first-letter/")).headers.get("location")).toBe("/the-first-letter");
    // The other posts are still drafts.
    expect((await ask("/p/members-only-notes")).status).toBe(404);
  });

  it("can be run again with no copies", async () => {
    const app = createApp({
      importFetch: (async () => new Response(PNG)) as unknown as typeof fetch,
    });
    const cookie = await signIn();
    const found = await listSubstackPosts(zipFile());
    await importPosts(found.posts, found.html, sender(app, cookie), () => {});
    const again = await importPosts(found.posts, found.html, sender(app, cookie), () => {});
    expect(again.outcomes.map((item) => item.status)).toEqual([
      "already",
      "already",
      "already",
      "already",
    ]);
    expect(outcomeSummary(again.outcomes)).toBe("0 posts added as drafts, 4 were already there.");
    expect(await db().select().from(posts)).toHaveLength(4);
    expect(await db().select().from(media)).toHaveLength(1);
  });
});
