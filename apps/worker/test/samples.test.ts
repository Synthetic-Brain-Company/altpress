import { env } from "cloudflare:test";
import { createAuth } from "@altpress/auth";
import {
  type Actor,
  AGENT_SCOPES,
  createAgentKey,
  createDraft,
  decideApproval,
  deletePost,
  exportPosts,
  exportSummary,
  getPublishedPost,
  installSamples,
  listExportMedia,
  listPosts,
  listPublicTerms,
  listPublishedPageAddresses,
  listPublishedPosts,
  listPublishedWithContent,
  type MediaStore,
  publishPost,
  readContentVersion,
  removeSamples,
  SAMPLES_PENDING_KEY,
  sampleSummary,
  saveEmailSettings,
  saveResendKey,
  searchPublishedPosts,
  sendIssue,
  sendTestEmail,
  updatePost,
} from "@altpress/core";
import { createKeyRing } from "@altpress/crypto";
import {
  activityEntries,
  and,
  approvalRequests,
  categories,
  createDb,
  eq,
  issues,
  media,
  posts,
  postTags,
  settings,
  subscribers,
  tags,
  user,
} from "@altpress/db";
import { createTestOutbox } from "@altpress/email";
import { TOOL_NAMES } from "@altpress/mcp";
import { beforeEach, describe, expect, it } from "vitest";
import { queueIssue } from "../../../packages/core/src/issue-queue";
import { SAMPLE_ITEMS, SLUGS, WALK_PICTURES } from "../../../packages/core/src/sample-content";
import { SAMPLES_PENDING_KEY as SETUP_KEY } from "../../../packages/create-altpress/src/samples-flag";
import { createApp } from "../src/app";
import { withSamples } from "../src/first-run";
import { resetDatabase } from "./migrate";
import { addTopic } from "./topic";

// Sample content (D-151): what a new site starts with, where it is kept out, and who can remove it.
const BASE_URL = "http://localhost:8787";
const AUTH_SECRET = "made-up-test-secret-that-is-long-enough-123456";
const MASTER_KEY = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
const RING = createKeyRing([{ version: 1, key: MASTER_KEY }]);
const testEnv = {
  ...env,
  SITE_URL: BASE_URL,
  BETTER_AUTH_SECRET: AUTH_SECRET,
  MASTER_KEY,
  ENV: "test",
};
const db = () => createDb(env.DB);
const app = createApp();
const DAY = 86_400_000;
const FAKE_PROVIDER_KEY = ["re", "madeUpKeyForTests123"].join("_");
const ctx = { waitUntil() {}, passThroughOnException() {} } as unknown as ExecutionContext;

let owner: Actor;

async function addUser(email: string, role: "owner" | "editor" | "author"): Promise<Actor> {
  const [row] = await db()
    .insert(user)
    .values({ name: "Example Person", email, emailVerified: true, role })
    .returning({ id: user.id });
  return { type: "user", id: row?.id ?? "", role };
}

async function cookieFor(email: string) {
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

async function ask() {
  await db().insert(settings).values({ key: SAMPLES_PENDING_KEY, value: "true" });
}

async function installed() {
  await ask();
  expect(await installSamples(db(), env.BUCKET)).toBe("installed");
}

const sampleRows = () => db().select().from(posts).where(eq(posts.isSample, true));
const bucketKeys = async () => (await env.BUCKET.list()).objects.map((object) => object.key);
const flagRows = () => db().select().from(settings).where(eq(settings.key, SAMPLES_PENDING_KEY));
const emptyDoc = { type: "doc", content: [] };

function wordsOf(node: unknown): string {
  if (typeof node !== "object" || node === null) return "";
  const item = node as { text?: string; content?: unknown[] };
  return [item.text ?? "", ...(item.content ?? []).map(wordsOf)].join(" ");
}
const docOf = (row: { content: string }) =>
  JSON.parse(row.content) as { content: { type: string }[] };
const countWords = (row: { content: string }) =>
  wordsOf(docOf(row)).split(/\s+/).filter(Boolean).length;

/** A post of the writer, live. */
async function writersPost(title: string, extra: { tags?: string[]; categoryId?: string } = {}) {
  const { post } = await createDraft(db(), owner, { title, content: emptyDoc, ...extra });
  await publishPost(db(), owner, post.id);
  return post;
}

beforeEach(async () => {
  await resetDatabase();
  // The bucket is not reset between tests, so empty it. Pictures of an earlier test must not count.
  const keys = (await env.BUCKET.list()).objects.map((object) => object.key);
  if (keys.length > 0) await env.BUCKET.delete(keys);
  owner = await addUser("owner@example.com", "owner");
});

describe("what a new site starts with", () => {
  it("is exactly 4 posts and 1 page, 4 pictures, 2 categories and 4 tags, all marked as samples", async () => {
    await installed();
    const rows = await sampleRows();
    expect(rows.filter((row) => row.kind === "post")).toHaveLength(4);
    expect(rows.filter((row) => row.kind === "page")).toHaveLength(1);
    expect(await db().select().from(posts)).toHaveLength(5);
    const pictures = await db().select().from(media);
    expect(pictures).toHaveLength(4);
    expect(pictures.every((row) => row.isSample && row.contentType === "image/png")).toBe(true);
    expect((await db().select().from(categories)).map((row) => row.name).sort()).toEqual([
      "Essays",
      "Notes",
    ]);
    expect((await db().select().from(tags)).map((row) => row.name).sort()).toEqual([
      "craft",
      "food",
      "newsletter",
      "walking",
    ]);
    // The pictures went through the normal media path: they are in R2 under their own IDs.
    expect((await bucketKeys()).sort()).toEqual(pictures.map((row) => `media/${row.id}`).sort());
  });

  it("uses the flag up, asks nothing twice, and leaves a site that has samples alone", async () => {
    await installed();
    expect(await flagRows()).toEqual([]);
    expect(await installSamples(db(), env.BUCKET)).toBe("skipped");
    await ask();
    expect(await installSamples(db(), env.BUCKET)).toBe("skipped");
    expect(await db().select().from(posts)).toHaveLength(5);
    expect(await db().select().from(media)).toHaveLength(4);
  });

  it("does nothing without the flag, which is how the update command leaves an old site", async () => {
    expect(await installSamples(db(), env.BUCKET)).toBe("skipped");
    expect(await db().select().from(posts)).toHaveLength(0);
    expect(await db().select().from(media)).toHaveLength(0);
  });

  it("asks for the flag by the name that setup saves", () => {
    expect(SAMPLES_PENDING_KEY).toBe(SETUP_KEY);
  });

  it("does nothing on a site that already has a post, even one in the trash, and uses the flag up", async () => {
    const { post } = await createDraft(db(), owner, { title: "My own first post" });
    await deletePost(db(), owner, post.id);
    await ask();
    expect(await installSamples(db(), env.BUCKET)).toBe("skipped");
    expect(await db().select().from(posts)).toHaveLength(1);
    expect(await db().select().from(media)).toHaveLength(0);
    expect(await flagRows()).toEqual([]);
  });

  it("waits, and keeps the flag, while there is no owner account yet", async () => {
    await db().delete(user);
    await ask();
    expect(await installSamples(db(), env.BUCKET)).toBe("waiting");
    expect(await db().select().from(posts)).toHaveLength(0);
    expect(await flagRows()).toHaveLength(1);
    await addUser("owner@example.com", "owner");
    expect(await installSamples(db(), env.BUCKET)).toBe("installed");
  });

  it("installs once when two requests arrive at the same moment", async () => {
    await ask();
    const results = await Promise.all([
      installSamples(db(), env.BUCKET),
      installSamples(db(), env.BUCKET),
    ]);
    expect(results.filter((result) => result === "installed")).toHaveLength(1);
    expect(await db().select().from(posts)).toHaveLength(5);
    expect(await db().select().from(media)).toHaveLength(4);
  });

  it("puts everything back and keeps the flag when a picture cannot be saved", async () => {
    let puts = 0;
    const failing: MediaStore = {
      put: async (key, value, options) => {
        puts += 1;
        if (puts === 3) throw new Error("R2 is down");
        return env.BUCKET.put(key, value, options);
      },
      delete: (key) => env.BUCKET.delete(key),
    };
    await ask();
    await expect(installSamples(db(), failing)).rejects.toThrow("R2 is down");
    expect(await db().select().from(posts)).toHaveLength(0);
    expect(await db().select().from(media)).toHaveLength(0);
    expect(await bucketKeys()).toEqual([]);
    expect(await flagRows()).toHaveLength(1);
    // The next run starts clean and works.
    expect(await installSamples(db(), env.BUCKET)).toBe("installed");
    expect(await db().select().from(posts)).toHaveLength(5);
  });

  it("is started by the first request that reaches the Worker, once, and never breaks the page", async () => {
    const calls: string[] = [];
    let mode: "installed" | "skipped" | "waiting" = "waiting";
    let now = 1_000;
    const front = withSamples(
      async () => new Response("page"),
      async () => {
        calls.push(mode);
        return mode;
      },
      () => now,
    );
    const get = (handler: typeof front) =>
      handler(new Request(`${BASE_URL}/`), testEnv as unknown as Env, ctx);
    // No owner yet: it looks again, but not on every request.
    expect(await (await get(front)).text()).toBe("page");
    await get(front);
    expect(calls).toEqual(["waiting"]);
    now += 11_000;
    mode = "installed";
    await get(front);
    await get(front);
    await get(front);
    expect(calls).toEqual(["waiting", "installed"]);
    // A failure is logged, the page still comes, and that Worker does not try again.
    const failures: string[] = [];
    const broken = withSamples(
      async () => new Response("page"),
      async () => {
        failures.push("tried");
        throw new Error("boom");
      },
    );
    expect(await (await get(broken)).text()).toBe("page");
    await get(broken);
    expect(failures).toEqual(["tried"]);
  });

  it("raises the content version and writes one entry to the activity log, by the system", async () => {
    const before = await readContentVersion(db());
    await installed();
    expect(await readContentVersion(db())).toBeGreaterThan(before);
    const entries = await db()
      .select()
      .from(activityEntries)
      .where(eq(activityEntries.action, "samples.installed"));
    expect(entries).toHaveLength(1);
    expect(entries[0]?.actorType).toBe("system");
    expect(JSON.parse(entries[0]?.details ?? "{}")).toEqual({ posts: 4, pages: 1, pictures: 4 });
  });
});

describe("what the samples say and how they look", () => {
  it("are spread over the last two weeks, never in the future, with the note newest", async () => {
    const now = Date.now();
    await installed();
    const rows = await sampleRows();
    for (const row of rows) {
      const at = row.publishedAt?.getTime() ?? 0;
      expect(at, row.slug).toBeLessThanOrEqual(Date.now());
      expect(at, row.slug).toBeGreaterThan(now - 15 * DAY);
      expect(row.status).toBe("published");
      expect(row.delivery).toBe("web");
      expect(row.authorId).toBeNull();
    }
    const days = new Set(rows.map((row) => Math.floor((row.publishedAt?.getTime() ?? 0) / DAY)));
    expect(days.size).toBeGreaterThanOrEqual(4);
    const newest = [...rows].sort(
      (a, b) => (b.publishedAt?.getTime() ?? 0) - (a.publishedAt?.getTime() ?? 0),
    )[0];
    expect(newest?.slug).toBe(SLUGS.welcome);
  });

  it("has a welcome note of about 150 words and a long read of about 1,200", async () => {
    await installed();
    const bySlug = new Map((await sampleRows()).map((row) => [row.slug, row]));
    const welcomeRow = bySlug.get(SLUGS.welcome);
    const essayRow = bySlug.get(SLUGS.essay);
    if (!welcomeRow || !essayRow) throw new Error("A sample is missing.");
    expect(countWords(welcomeRow)).toBeGreaterThan(120);
    expect(countWords(welcomeRow)).toBeLessThan(190);
    expect(countWords(essayRow)).toBeGreaterThan(1100);
    expect(countWords(essayRow)).toBeLessThan(1350);
    const blocks = docOf(essayRow).content.map((block) => block.type);
    expect(blocks.filter((type) => type === "heading").length).toBeGreaterThanOrEqual(3);
    expect(blocks.filter((type) => type === "blockquote")).toHaveLength(1);
    expect(blocks.filter((type) => type === "bulletList" || type === "orderedList")).toHaveLength(
      1,
    );
    const tagRows = await db()
      .select({ name: tags.name })
      .from(postTags)
      .innerJoin(tags, eq(tags.id, postTags.tagId))
      .where(eq(postTags.postId, essayRow.id));
    expect(tagRows).toHaveLength(2);
  });

  it("has a post with four pictures, each with alt text and a caption, and one is the cover", async () => {
    await installed();
    const walk = (await sampleRows()).find((row) => row.slug === SLUGS.walk);
    const doc = JSON.parse(walk?.content ?? "{}") as {
      content: { type: string; attrs?: { src: string; alt: string } }[];
    };
    const images = doc.content.filter((block) => block.type === "image");
    expect(images).toHaveLength(4);
    const pictureIds = (await db().select().from(media)).map((row) => `/media/${row.id}`);
    for (const [index, image] of images.entries()) {
      expect(pictureIds).toContain(image.attrs?.src);
      expect(image.attrs?.alt).toBe(WALK_PICTURES[index]?.alt);
      expect(image.attrs?.alt?.length).toBeGreaterThan(20);
      expect(wordsOf(doc.content[doc.content.indexOf(image) + 1])).toContain(
        WALK_PICTURES[index]?.caption,
      );
    }
    expect(`/media/${walk?.coverMediaId}`).toBe(images[0]?.attrs?.src);
  });

  it("has an issue with three numbered sections that link to the site's own other samples", async () => {
    await installed();
    const issue = (await sampleRows()).find((row) => row.slug === SLUGS.issue);
    if (!issue) throw new Error("The issue is missing.");
    const headings = docOf(issue).content.filter((block) => block.type === "heading");
    expect(headings.map((block) => wordsOf(block).trim()[0])).toEqual(["1", "2", "3"]);
    for (const slug of [SLUGS.essay, SLUGS.walk, SLUGS.welcome]) {
      expect(issue.content).toContain(`"href":"/${slug}"`);
    }
    expect(issue.content).not.toMatch(/https?:/);
  });

  it("has an About page, writes no em dash anywhere and names no outside address", async () => {
    await installed();
    const rows = await sampleRows();
    const about = rows.find((row) => row.slug === SLUGS.about);
    expect(about?.kind).toBe("page");
    expect(wordsOf(JSON.parse(about?.content ?? "{}"))).toMatch(/replace this page/i);
    for (const row of rows) {
      expect(`${row.title} ${row.subtitle} ${row.content}`, row.slug).not.toMatch(/\u2014|\u2013/);
      expect(row.content, row.slug).not.toMatch(/https?:/);
    }
    expect(SAMPLE_ITEMS).toHaveLength(5);
  });
});

describe("where samples are kept out, and where they still show", () => {
  it("are left out of the RSS feed, the sitemap lists, llms.txt and the machine-readable tag and category lists", async () => {
    await installed();
    await writersPost("My own post", { tags: ["mine"] });
    const feed = await listPublishedWithContent(db(), 20);
    expect(feed.map((post) => post.slug)).toEqual(["my-own-post"]);
    const forMachines = await listPublishedPosts(db(), { excludeSamples: true });
    expect(forMachines.items.map((post) => post.slug)).toEqual(["my-own-post"]);
    expect(await listPublishedPageAddresses(db())).toEqual([]);
    expect(await listPublicTerms(db())).toEqual({
      tags: [{ name: "mine", slug: "mine" }],
      categories: [],
    });
  });

  it("show on the site's own home page, category and tag pages, and in its search", async () => {
    await installed();
    expect((await listPublishedPosts(db())).items).toHaveLength(4);
    expect((await listPublishedPosts(db(), { category: "essays" })).items).toHaveLength(2);
    expect((await listPublishedPosts(db(), { tag: "craft" })).items).toHaveLength(1);
    expect((await searchPublishedPosts(db(), "bakery")).map((hit) => hit.slug)).toContain(
      SLUGS.essay,
    );
    expect((await getPublishedPost(db(), SLUGS.about))?.title).toBe("About");
  });

  it("say so on the post: a sample is marked, a post of the writer is not", async () => {
    await installed();
    await writersPost("Mine");
    expect((await getPublishedPost(db(), SLUGS.essay))?.isSample).toBe(true);
    expect((await getPublishedPost(db(), SLUGS.about))?.isSample).toBe(true);
    expect((await getPublishedPost(db(), "mine"))?.isSample).toBe(false);
  });

  it("are marked in the Posts list, counted apart, and stay samples after an edit", async () => {
    await installed();
    await writersPost("Mine");
    const list = await listPosts(db(), owner, {});
    expect(list.items.filter((item) => item.isSample)).toHaveLength(5);
    expect(list.items.find((item) => item.title === "Mine")?.isSample).toBe(false);
    expect(list.counts.published).toBe(6);
    expect(list.sampleCounts.published).toBe(5);
    expect(list.sampleCounts.all).toBe(5);
    const sample = list.items.find((item) => item.slug === SLUGS.welcome);
    await updatePost(db(), owner, sample?.id ?? "", { title: "Hello from me" });
    const after = await listPosts(db(), owner, {});
    expect(after.items.find((item) => item.id === sample?.id)?.isSample).toBe(true);
  });

  it("are in an export only when the owner asks for them", async () => {
    await installed();
    await createDraft(db(), owner, { title: "Mine", content: emptyDoc });
    const collect = async (options?: { includeSamples?: boolean }) => {
      const slugs: string[] = [];
      for await (const item of exportPosts(db(), owner, options)) slugs.push(item.slug);
      return slugs;
    };
    expect(await collect()).toEqual(["mine"]);
    expect(await collect({ includeSamples: true })).toHaveLength(6);
    expect((await exportSummary(db(), owner)).posts).toBe(1);
    expect((await exportSummary(db(), owner, { includeSamples: true })).posts).toBe(6);
    expect(await listExportMedia(db(), owner)).toHaveLength(0);
    expect(await listExportMedia(db(), owner, { includeSamples: true })).toHaveLength(4);
    expect((await exportSummary(db(), owner)).media).toBe(0);
    expect((await exportSummary(db(), owner, { includeSamples: true })).media).toBe(4);
  });

  it("follow the same rule in the export routes (off unless ?includeSamples=true)", async () => {
    await installed();
    const cookie = await cookieFor("owner@example.com");
    const summary = async (query: string) =>
      (await (
        await app.request(
          `${BASE_URL}/api/v1/exports/summary${query}`,
          { headers: { cookie } },
          testEnv,
        )
      ).json()) as { posts: number; media: number };
    expect(await summary("")).toMatchObject({ posts: 0, media: 0 });
    expect(await summary("?includeSamples=true")).toMatchObject({ posts: 5, media: 4 });
    expect(await summary("?includeSamples=yes")).toMatchObject({ posts: 0, media: 0 });
  });
});

describe("a sample post is never emailed", () => {
  async function connectResend() {
    await saveResendKey(db(), RING, owner, FAKE_PROVIDER_KEY);
    await saveEmailSettings(db(), RING, owner, {
      fromAddress: "hello@news.example.test",
      segmentId: "seg_made_up_1",
      postalAddress: "1 Example Road\nTown, 12345",
    });
    await addTopic(db(), RING);
    await db().insert(subscribers).values({
      email: "reader@example.test",
      status: "confirmed",
      requestedAt: new Date(),
      confirmedAt: new Date(),
    });
  }
  const sampleId = async () =>
    (await sampleRows()).find((row) => row.slug === SLUGS.essay)?.id ?? "";
  async function keyActor(): Promise<{ actor: Actor; secret: string }> {
    const created = await createAgentKey(db(), owner, { name: "Agent", scopes: ["send:request"] });
    return {
      actor: { type: "agent_key", id: created.key.id, scopes: ["send:request"] },
      secret: created.secret,
    };
  }

  it("is refused for an issue, even when Resend is connected and a reader has confirmed", async () => {
    await installed();
    await connectResend();
    await expect(sendIssue(db(), RING, owner, await sampleId())).rejects.toMatchObject({
      code: "conflict",
      message: expect.stringContaining("sample post"),
    });
    expect(await db().select().from(issues)).toHaveLength(0);
    expect(await db().select().from(approvalRequests)).toHaveLength(0);
  });

  it("is refused for an issue on a site that has not connected Resend yet", async () => {
    await installed();
    await expect(sendIssue(db(), RING, owner, await sampleId())).rejects.toMatchObject({
      message: expect.stringContaining("sample post"),
    });
  });

  it("is refused when an agent key asks, and no request is left for a person to approve", async () => {
    await installed();
    await connectResend();
    const { actor } = await keyActor();
    await expect(sendIssue(db(), RING, actor, await sampleId())).rejects.toMatchObject({
      code: "conflict",
    });
    expect(await db().select().from(approvalRequests)).toHaveLength(0);
  });

  it("is refused by the request_send tool, in words the agent can read", async () => {
    await installed();
    await connectResend();
    const { secret } = await keyActor();
    const reply = await app.request(
      `${BASE_URL}/mcp`,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
          host: "localhost:8787",
          authorization: `Bearer ${secret}`,
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/call",
          params: { name: "request_send", arguments: { postId: await sampleId() } },
        }),
      },
      testEnv,
      ctx,
    );
    const text = await reply.text();
    expect(text).toContain("sample post");
    expect(text).toContain('"isError":true');
    expect(await db().select().from(approvalRequests)).toHaveLength(0);
    expect(await db().select().from(issues)).toHaveLength(0);
  });

  it("is refused for a test email, and nothing goes out", async () => {
    await installed();
    let delivered = 0;
    await expect(
      sendTestEmail(db(), owner, await sampleId(), async () => {
        delivered += 1;
      }),
    ).rejects.toMatchObject({ code: "conflict", message: expect.stringContaining("sample post") });
    expect(delivered).toBe(0);
    const cookie = await cookieFor("owner@example.com");
    const reply = await app.request(
      `${BASE_URL}/api/v1/issues/test`,
      {
        method: "POST",
        headers: { "content-type": "application/json", cookie },
        body: JSON.stringify({ postId: await sampleId() }),
      },
      testEnv,
    );
    expect(reply.status).toBe(409);
  });

  it("is refused at the queue, and when a person approves an old request for it", async () => {
    await installed();
    await connectResend();
    const postId = await sampleId();
    await expect(
      queueIssue(db(), owner, {
        postId,
        scheduledFor: null,
        requestedBy: { type: "user", id: owner.type === "user" ? owner.id : "" },
      }),
    ).rejects.toMatchObject({ code: "conflict" });
    // A request that somehow waits for a sample post cannot be approved into an issue.
    const [request] = await db()
      .insert(approvalRequests)
      .values({
        kind: "issues.send",
        targetType: "post",
        targetId: postId,
        title: "Sample",
        willHappen: "Email it.",
        preview: "",
        requestedByType: "agent_key",
        requestedById: "key_made_up",
        expiresAt: new Date(Date.now() + DAY),
      })
      .returning({ id: approvalRequests.id });
    await expect(decideApproval(db(), owner, request?.id ?? "", "approved")).rejects.toMatchObject({
      code: "conflict",
    });
    expect(await db().select().from(issues)).toHaveLength(0);
  });

  it("does not stop the writer's own posts from being emailed", async () => {
    await installed();
    await connectResend();
    const post = await writersPost("Mine");
    expect((await sendIssue(db(), RING, owner, post.id)).outcome).toBe("queued");
  });
});

describe("removing the samples", () => {
  const remove = (actor: Actor) => removeSamples(db(), env.BUCKET, actor);

  it("counts what the banner says", async () => {
    await installed();
    expect(await sampleSummary(db(), owner)).toEqual({ posts: 4, pages: 1, pictures: 4 });
  });

  it("removes every sample post, the page and the pictures in the database and in R2, and the labels only they used", async () => {
    await installed();
    expect(await remove(owner)).toEqual({
      posts: 4,
      pages: 1,
      pictures: 4,
      categories: 2,
      tags: 4,
    });
    expect(await db().select().from(posts)).toHaveLength(0);
    expect(await db().select().from(media)).toHaveLength(0);
    expect(await db().select().from(categories)).toHaveLength(0);
    expect(await db().select().from(tags)).toHaveLength(0);
    expect(await db().select().from(postTags)).toHaveLength(0);
    expect(await bucketKeys()).toEqual([]);
    expect(await searchPublishedPosts(db(), "bakery")).toEqual([]);
    expect(await sampleSummary(db(), owner)).toEqual({ posts: 0, pages: 0, pictures: 0 });
  });

  it("removes a sample that is in the trash too", async () => {
    await installed();
    const welcome = (await sampleRows()).find((row) => row.slug === SLUGS.welcome);
    await deletePost(db(), owner, welcome?.id ?? "");
    expect((await sampleSummary(db(), owner)).posts).toBe(3);
    await remove(owner);
    expect(await db().select().from(posts)).toHaveLength(0);
  });

  it("removes nothing that the writer made, including a tag or a category the writer also uses", async () => {
    await installed();
    const [essays] = await db().select().from(categories).where(eq(categories.slug, "essays"));
    await db().insert(categories).values({ name: "Plain", slug: "plain" });
    await writersPost("My own post", { tags: ["craft", "mine"], categoryId: essays?.id });
    const result = await remove(owner);
    expect(result.posts).toBe(4);
    expect((await db().select().from(posts)).map((row) => row.title)).toEqual(["My own post"]);
    // The writer uses "craft" and "Essays", so they stay. "Notes" and the other tags go.
    expect((await db().select().from(tags)).map((row) => row.name).sort()).toEqual([
      "craft",
      "mine",
    ]);
    expect((await db().select().from(categories)).map((row) => row.name).sort()).toEqual([
      "Essays",
      "Plain",
    ]);
  });

  it("leaves a picture the writer uploaded, and a post that has no sample mark", async () => {
    await installed();
    const { post } = await createDraft(db(), owner, { title: "Mine", content: emptyDoc });
    await db().insert(media).values({
      id: "med_0000000000000000000000ab",
      filename: "mine.png",
      contentType: "image/png",
      byteSize: 10,
      width: 1,
      height: 1,
      createdByType: "user",
      createdById: "usr_x",
    });
    await remove(owner);
    expect((await db().select().from(media)).map((row) => row.filename)).toEqual(["mine.png"]);
    expect((await db().select().from(posts)).map((row) => row.id)).toEqual([post.id]);
  });

  it("writes who did it and how many to the activity log, and raises the content version", async () => {
    await installed();
    const before = await readContentVersion(db());
    const editor = await addUser("editor@example.com", "editor");
    await remove(editor);
    expect(await readContentVersion(db())).toBeGreaterThan(before);
    const [entry] = await db()
      .select()
      .from(activityEntries)
      .where(eq(activityEntries.action, "samples.removed"));
    expect(entry?.actorType).toBe("user");
    expect(entry?.actorId).toBe(editor.type === "user" ? editor.id : "");
    expect(JSON.parse(entry?.details ?? "{}")).toEqual({ posts: 4, pages: 1, pictures: 4 });
  });

  it("is safe to press twice: the second time there is nothing left and nothing is logged", async () => {
    await installed();
    await remove(owner);
    expect(await remove(owner)).toEqual({
      posts: 0,
      pages: 0,
      pictures: 0,
      categories: 0,
      tags: 0,
    });
    expect(
      await db()
        .select()
        .from(activityEntries)
        .where(eq(activityEntries.action, "samples.removed")),
    ).toHaveLength(1);
  });

  it("is never done by an author, an agent key, a key with every scope or the system", async () => {
    await installed();
    const author = await addUser("author@example.com", "author");
    const created = await createAgentKey(db(), owner, { name: "All", scopes: [...AGENT_SCOPES] });
    const everything: Actor = {
      type: "agent_key",
      id: created.key.id,
      scopes: [...AGENT_SCOPES],
    };
    for (const actor of [author, everything, { type: "system" } as Actor]) {
      await expect(remove(actor)).rejects.toMatchObject({ code: "not_allowed" });
      await expect(sampleSummary(db(), actor)).rejects.toMatchObject({ code: "not_allowed" });
    }
    expect(await sampleRows()).toHaveLength(5);
    expect(await bucketKeys()).toHaveLength(4);
  });

  it("does not come back: after removing, a new start of the Worker installs nothing", async () => {
    await installed();
    await remove(owner);
    expect(await installSamples(db(), env.BUCKET)).toBe("skipped");
    expect(await db().select().from(posts)).toHaveLength(0);
  });
});

describe("the sample routes", () => {
  const call = (method: "GET" | "DELETE", headers: Record<string, string> = {}) =>
    app.request(`${BASE_URL}/api/v1/samples`, { method, headers }, testEnv);

  it("show the numbers to an owner and an editor, and remove on DELETE", async () => {
    await installed();
    await addUser("editor@example.com", "editor");
    for (const email of ["owner@example.com", "editor@example.com"]) {
      const reply = await call("GET", { cookie: await cookieFor(email) });
      expect(reply.status).toBe(200);
      expect(await reply.json()).toEqual({ posts: 4, pages: 1, pictures: 4 });
    }
    const deleted = await call("DELETE", { cookie: await cookieFor("editor@example.com") });
    expect(deleted.status).toBe(200);
    expect(await deleted.json()).toMatchObject({ posts: 4, pages: 1, pictures: 4 });
    expect(await db().select().from(posts)).toHaveLength(0);
  });

  it("refuse an author (403), a visitor (401) and any agent key (401, with every scope too)", async () => {
    await installed();
    await addUser("author@example.com", "author");
    const cookie = await cookieFor("author@example.com");
    expect((await call("GET", { cookie })).status).toBe(403);
    expect((await call("DELETE", { cookie })).status).toBe(403);
    expect((await call("GET")).status).toBe(401);
    expect((await call("DELETE")).status).toBe(401);
    const created = await createAgentKey(db(), owner, { name: "All", scopes: [...AGENT_SCOPES] });
    for (const method of ["GET", "DELETE"] as const) {
      const reply = await call(method, { authorization: `Bearer ${created.secret}` });
      expect(reply.status, method).toBe(401);
    }
    expect(await sampleRows()).toHaveLength(5);
    expect(await bucketKeys()).toHaveLength(4);
  });

  it("have no MCP tool beside them", () => {
    for (const name of TOOL_NAMES) expect(name).not.toMatch(/sample/i);
    expect(TOOL_NAMES.some((name) => /^(remove|delete|purge)/.test(name))).toBe(false);
  });

  it("put the sample mark in the Posts list answer and the counts apart", async () => {
    await installed();
    const cookie = await cookieFor("owner@example.com");
    const reply = await app.request(`${BASE_URL}/api/v1/posts`, { headers: { cookie } }, testEnv);
    const body = (await reply.json()) as {
      data: { isSample: boolean }[];
      counts: { published: number };
      sampleCounts: { published: number };
    };
    expect(body.data.every((item) => item.isSample)).toBe(true);
    expect(body.counts.published).toBe(5);
    expect(body.sampleCounts.published).toBe(5);
  });

  it("keep the rows themselves after an edit (editing a sample is fine)", async () => {
    await installed();
    const [row] = await db()
      .select()
      .from(posts)
      .where(and(eq(posts.slug, SLUGS.about)));
    await updatePost(db(), owner, row?.id ?? "", { title: "About me" });
    expect((await sampleSummary(db(), owner)).pages).toBe(1);
  });
});
