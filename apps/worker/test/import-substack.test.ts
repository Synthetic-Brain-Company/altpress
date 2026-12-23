import { env } from "cloudflare:test";
import { createAuth } from "@altpress/auth";
import { assertCanImport, createAgentKey, findImportedDraft, importDraft } from "@altpress/core";
import { activityEntries, createDb, eq, media, postRedirects, posts, user } from "@altpress/db";
import { createTestOutbox } from "@altpress/email";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app";
import {
  FETCH_TIMEOUT_MS,
  fetchPicture,
  MAX_REDIRECTS,
  pictureSource,
} from "../src/import-pictures";
import { MAX_PICTURES } from "../src/import-substack";
import { MAX_HTML_LENGTH } from "../src/imports-routes";
import { resetDatabase } from "./migrate";

const BASE_URL = "http://localhost:8787";
const AUTH_SECRET = "made-up-test-secret-that-is-long-enough-123456";
const MASTER_KEY = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
const owner = { type: "user", id: "usr_00000000000000000000000a", role: "owner" } as const;
const testEnv = {
  ...env,
  ENV: "test",
  SITE_URL: BASE_URL,
  BETTER_AUTH_SECRET: AUTH_SECRET,
  MASTER_KEY,
} as unknown as Env;
const db = () => createDb(env.DB);

const be32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const png = (width = 40, height = 30) =>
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
    ...be32(width),
    ...be32(height),
    8,
    6,
    0,
    0,
    0,
  ]);

const PICTURE = "https://substack-post-media.s3.amazonaws.com/public/images/a.png";
const OTHER = "https://substack-post-media.s3.amazonaws.com/public/images/b.png";

/** A fetch that answers with a picture, and remembers what it was asked. */
function fakeFetch(
  answer: (url: string) => Response | Promise<Response> = () => new Response(png()),
) {
  return vi.fn(async (input: RequestInfo | URL) => answer(String(input)));
}
const asFetch = (fn: ReturnType<typeof fakeFetch>) => fn as unknown as typeof fetch;

async function signIn(email: string, role: "owner" | "editor" | "author") {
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
    `${BASE_URL}/api/v1/imports/substack/posts`,
    {
      method: "POST",
      headers: { ...headers, "content-type": "application/json", origin: BASE_URL },
      body: typeof body === "string" ? body : JSON.stringify(body),
    },
    testEnv,
  );
}

const post = (extra: Record<string, unknown> = {}) => ({
  sourceId: "111.first-post",
  title: "First post",
  subtitle: "A start",
  slug: "first-post",
  html: `<p>Hello</p><img src="${PICTURE}" alt="A cat"><p>Bye</p>`,
  ...extra,
});

beforeEach(async () => {
  await resetDatabase();
  const listed = await env.BUCKET.list({ prefix: "media/" });
  if (listed.objects.length > 0) await env.BUCKET.delete(listed.objects.map((item) => item.key));
});

describe("pictureSource", () => {
  it("accepts Substack's picture hosts over https", () => {
    for (const url of [
      PICTURE,
      "https://substackcdn.com/image/fetch/x.png",
      "https://cdn.substack.com/a.png",
      "https://example.substackcdn.com/a.png",
    ]) {
      expect(pictureSource(url)?.toString(), url).toBe(new URL(url).toString());
    }
  });

  it("refuses everything else", () => {
    for (const url of [
      "http://substackcdn.com/a.png",
      "https://evilsubstackcdn.com/a.png",
      "https://substack.com.evil.test/a.png",
      "https://substack.com/a.png",
      "https://user:pass@substackcdn.com/a.png",
      "https://substackcdn.com:8443/a.png",
      "https://other-bucket.s3.amazonaws.com/a.png",
      "https://127.0.0.1/a.png",
      "https://localhost/a.png",
      "https://[::1]/a.png",
      "ftp://substackcdn.com/a.png",
      "javascript:alert(1)",
      "//substackcdn.com/a.png",
      "/media/med_x",
      "not a url",
      "",
    ]) {
      expect(pictureSource(url), url).toBeNull();
    }
  });

  it("fetches the original picture instead of the resized wrapper", () => {
    const wrapped = `https://substackcdn.com/image/fetch/$s_!x!,w_1456,f_auto,q_auto:good/${encodeURIComponent(PICTURE)}`;
    expect(pictureSource(wrapped)?.toString()).toBe(PICTURE);
  });

  it("keeps the wrapper when the original is somewhere we do not fetch from", () => {
    const evil = `https://substackcdn.com/image/fetch/w_1456/${encodeURIComponent("https://evil.test/a.png")}`;
    expect(pictureSource(evil)?.toString()).toBe(evil);
    const loop = `https://substackcdn.com/image/fetch/w_1/${encodeURIComponent("https://substackcdn.com/x.png")}`;
    expect(pictureSource(loop)?.hostname).toBe("substackcdn.com");
    expect(
      pictureSource("https://substackcdn.com/image/fetch/https%3A%2F%2F%E0%A4%A.png")?.hostname,
    ).toBe("substackcdn.com");
  });
});

describe("fetchPicture", () => {
  it("fetches with no cookie and no key, and without following redirects by itself", async () => {
    const fetchFn = fakeFetch();
    const file = await fetchPicture(PICTURE, 10_000, asFetch(fetchFn));
    expect(file?.bytes).toEqual(png());
    expect(file?.filename).toBe("a.png");
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(PICTURE);
    expect(init.redirect).toBe("manual");
    expect(Object.keys(init.headers as object)).toEqual(["accept"]);
    expect("credentials" in init).toBe(false);
    expect(FETCH_TIMEOUT_MS).toBe(10_000);
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it("never fetches an address that is not allowed", async () => {
    const fetchFn = fakeFetch();
    expect(await fetchPicture("https://evil.test/a.png", 10_000, asFetch(fetchFn))).toBeNull();
    expect(await fetchPicture("http://substackcdn.com/a.png", 10_000, asFetch(fetchFn))).toBeNull();
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it("follows a redirect to an allowed host, and refuses one to another host", async () => {
    const good = fakeFetch((url) =>
      url === PICTURE
        ? new Response(null, { status: 302, headers: { location: OTHER } })
        : new Response(png()),
    );
    expect((await fetchPicture(PICTURE, 10_000, asFetch(good)))?.filename).toBe("b.png");
    expect(good).toHaveBeenCalledTimes(2);

    const bad = fakeFetch(
      () => new Response(null, { status: 302, headers: { location: "http://169.254.169.254/x" } }),
    );
    expect(await fetchPicture(PICTURE, 10_000, asFetch(bad))).toBeNull();
    expect(bad).toHaveBeenCalledTimes(1);

    const relative = fakeFetch((url) =>
      url === PICTURE
        ? new Response(null, { status: 301, headers: { location: "/public/images/b.png" } })
        : new Response(png()),
    );
    expect((await fetchPicture(PICTURE, 10_000, asFetch(relative)))?.filename).toBe("b.png");
  });

  it("gives up after too many redirects, and on a redirect with no place to go", async () => {
    const loop = fakeFetch(() => new Response(null, { status: 302, headers: { location: OTHER } }));
    expect(await fetchPicture(PICTURE, 10_000, asFetch(loop))).toBeNull();
    expect(MAX_REDIRECTS).toBe(3);
    expect(loop).toHaveBeenCalledTimes(4);
    const nowhere = fakeFetch(() => new Response(null, { status: 302 }));
    expect(await fetchPicture(PICTURE, 10_000, asFetch(nowhere))).toBeNull();
  });

  it("returns null for an error, an empty body, a throw, and a body that is too big", async () => {
    expect(
      await fetchPicture(
        PICTURE,
        10_000,
        asFetch(fakeFetch(() => new Response("no", { status: 404 }))),
      ),
    ).toBeNull();
    expect(
      await fetchPicture(
        PICTURE,
        10_000,
        asFetch(fakeFetch(() => new Response(new Uint8Array(0)))),
      ),
    ).toBeNull();
    const thrower = vi.fn(async () => {
      throw new Error("network down");
    });
    expect(await fetchPicture(PICTURE, 10_000, thrower as unknown as typeof fetch)).toBeNull();

    // A size in the header is believed only to refuse early, before any of the body is read.
    let pulls = 0;
    let stopped = false;
    const unread = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulls += 1;
        controller.enqueue(new Uint8Array(10));
      },
      cancel() {
        stopped = true;
      },
    });
    const big = fakeFetch(() => new Response(unread, { headers: { "content-length": "500" } }));
    expect(await fetchPicture(PICTURE, 100, asFetch(big))).toBeNull();
    expect(stopped).toBe(true);
    expect(pulls).toBeLessThanOrEqual(2);
    // A body with no size at all is counted as it comes.
    const quiet = fakeFetch(() => new Response(new Uint8Array(500)));
    expect(await fetchPicture(PICTURE, 100, asFetch(quiet))).toBeNull();
    // A body with no size header is counted while it is read, and the read is stopped.
    let cancelled = false;
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        controller.enqueue(new Uint8Array(60));
      },
      cancel() {
        cancelled = true;
      },
    });
    expect(
      await fetchPicture(PICTURE, 100, asFetch(fakeFetch(() => new Response(stream)))),
    ).toBeNull();
    expect(cancelled).toBe(true);
    // Exactly at the limit is fine.
    expect(
      (
        await fetchPicture(
          PICTURE,
          50,
          asFetch(fakeFetch(() => new Response(new Uint8Array(50).fill(1)))),
        )
      )?.bytes.length,
    ).toBe(50);
  });
});

describe("POST /api/v1/imports/substack/posts", () => {
  it("brings a post in as a draft, with its picture copied into our storage", async () => {
    const fetchFn = fakeFetch();
    const app = createApp({ importFetch: asFetch(fetchFn) });
    const cookie = await signIn("owner@example.test", "owner");
    const res = await send(app, post(), { cookie });
    expect(res.status).toBe(201);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = (await res.json()) as {
      data: { postId: string; created: boolean; pictures: Record<string, number> };
    };
    expect(body.data.created).toBe(true);
    expect(body.data.pictures).toEqual({ copied: 1, failed: 0, skipped: 0 });

    const [saved] = await db().select().from(posts).where(eq(posts.id, body.data.postId));
    expect(saved).toMatchObject({
      title: "First post",
      subtitle: "A start",
      slug: "first-post",
      status: "draft",
      delivery: "none",
      publishedAt: null,
      scheduledAt: null,
      idempotencyKey: "substack:111.first-post",
    });
    const content = JSON.parse(saved?.content ?? "{}") as {
      content: { type: string; attrs?: Record<string, unknown> }[];
    };
    expect(content.content.map((node) => node.type)).toEqual(["paragraph", "image", "paragraph"]);
    const image = content.content[1]?.attrs ?? {};
    expect(image).toMatchObject({ alt: "A cat", width: 40, height: 30 });
    expect(String(image.src)).toMatch(/^\/media\/med_[0-9A-Za-z]{24}$/);
    expect(JSON.stringify(content)).not.toContain("substack");

    const [file] = await db().select().from(media);
    expect(`/media/${file?.id}`).toBe(image.src);
    expect(await env.BUCKET.head(`media/${file?.id}`)).not.toBeNull();
    expect(fetchFn).toHaveBeenCalledTimes(1);

    const log = await db()
      .select()
      .from(activityEntries)
      .where(eq(activityEntries.action, "post.draft_created"));
    expect(log).toHaveLength(1);
    expect(log[0]?.actorType).toBe("user");
  });

  it("keeps the old Substack address as a redirect for the new post", async () => {
    const app = createApp({ importFetch: asFetch(fakeFetch()) });
    const cookie = await signIn("owner@example.test", "owner");
    const res = await send(app, post(), { cookie });
    const body = (await res.json()) as { data: { postId: string; redirect: string | null } };
    expect(body.data.redirect).toBe("/p/first-post");
    const rows = await db().select().from(postRedirects);
    expect(rows.map((row) => [row.oldPath, row.postId])).toEqual([
      ["/p/first-post", body.data.postId],
    ]);
  });

  it("makes no redirect for a slug that is not a plain slug", async () => {
    const app = createApp({ importFetch: asFetch(fakeFetch()) });
    const cookie = await signIn("owner@example.test", "owner");
    let n = 0;
    for (const slug of ["", "a b", "../x", "x/y", "x?y=1", "-start", "a".repeat(201), "\u00e9"]) {
      n += 1;
      const res = await send(app, post({ sourceId: `${n}.x`, slug }), { cookie });
      expect(res.status, slug).toBe(201);
      expect(
        ((await res.json()) as { data: { redirect: unknown } }).data.redirect,
        slug,
      ).toBeNull();
    }
    expect(await db().select().from(postRedirects)).toHaveLength(0);
  });

  it("gives a post that was imported without a redirect its redirect on a second run", async () => {
    const fetchFn = fakeFetch();
    const app = createApp({ importFetch: asFetch(fetchFn) });
    const cookie = await signIn("owner@example.test", "owner");
    await send(app, post(), { cookie });
    await db().delete(postRedirects);
    const res = await send(app, post(), { cookie });
    expect(res.status).toBe(200);
    expect(((await res.json()) as { data: { redirect: string } }).data.redirect).toBe(
      "/p/first-post",
    );
    expect(await db().select().from(postRedirects)).toHaveLength(1);
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it("does nothing the second time: no new post, no new picture, no fetch", async () => {
    const fetchFn = fakeFetch();
    const app = createApp({ importFetch: asFetch(fetchFn) });
    const cookie = await signIn("owner@example.test", "owner");
    const first = (await (await send(app, post(), { cookie })).json()) as {
      data: { postId: string };
    };
    const res = await send(app, post({ title: "Changed" }), { cookie });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: { postId: string; created: boolean } };
    expect(body.data).toMatchObject({ postId: first.data.postId, created: false });
    expect(await db().select().from(posts)).toHaveLength(1);
    expect(await db().select().from(media)).toHaveLength(1);
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it("leaves out a picture that cannot be copied, and still saves the post", async () => {
    const fetchFn = fakeFetch((url) =>
      url === PICTURE ? new Response("no", { status: 404 }) : new Response(png()),
    );
    const app = createApp({ importFetch: asFetch(fetchFn) });
    const cookie = await signIn("owner@example.test", "owner");
    const html = `<p>a</p><img src="${PICTURE}"><img src="${OTHER}"><img src="https://evil.test/x.png"><img src="/media/med_x"><p>b</p>`;
    const res = await send(app, post({ html }), { cookie });
    const body = (await res.json()) as {
      data: { postId: string; pictures: Record<string, number> };
    };
    // The 404, the other host and the local path fail. One copies.
    expect(body.data.pictures).toEqual({ copied: 1, failed: 3, skipped: 0 });
    const [saved] = await db().select().from(posts).where(eq(posts.id, body.data.postId));
    const images = (
      JSON.parse(saved?.content ?? "{}") as { content: { type: string }[] }
    ).content.filter((node) => node.type === "image");
    expect(images).toHaveLength(1);
    expect(fetchFn.mock.calls.map((call) => String(call[0]))).toEqual([PICTURE, OTHER]);
  });

  it("copies a picture that appears twice once", async () => {
    const fetchFn = fakeFetch();
    const app = createApp({ importFetch: asFetch(fetchFn) });
    const cookie = await signIn("owner@example.test", "owner");
    await send(app, post({ html: `<img src="${PICTURE}"><p>x</p><img src="${PICTURE}">` }), {
      cookie,
    });
    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(await db().select().from(media)).toHaveLength(1);
  });

  it("copies at most the limit of pictures, and says how many it left", async () => {
    const fetchFn = fakeFetch();
    const app = createApp({ importFetch: asFetch(fetchFn) });
    const cookie = await signIn("owner@example.test", "owner");
    expect(MAX_PICTURES).toBe(30);
    const html = Array.from(
      { length: MAX_PICTURES + 3 },
      (_, i) => `<img src="https://substack-post-media.s3.amazonaws.com/p/${i}.png">`,
    ).join("");
    const body = (await (await send(app, post({ html }), { cookie })).json()) as {
      data: { pictures: Record<string, number> };
    };
    expect(body.data.pictures).toEqual({ copied: MAX_PICTURES, failed: 0, skipped: 3 });
    expect(fetchFn).toHaveBeenCalledTimes(MAX_PICTURES);
  });

  it("leaves out a file that is not a picture that AltPress can use", async () => {
    const fetchFn = fakeFetch(() => new Response("<html>not a picture</html>"));
    const app = createApp({ importFetch: asFetch(fetchFn) });
    const cookie = await signIn("owner@example.test", "owner");
    const body = (await (await send(app, post(), { cookie })).json()) as {
      data: { pictures: Record<string, number> };
    };
    expect(body.data.pictures).toEqual({ copied: 0, failed: 1, skipped: 0 });
    expect(await db().select().from(media)).toHaveLength(0);
    expect((await env.BUCKET.list({ prefix: "media/" })).objects).toHaveLength(0);
  });

  it("cleans the HTML: scripts, frames, unsafe links and event handlers do not come in", async () => {
    const app = createApp({ importFetch: asFetch(fakeFetch()) });
    const cookie = await signIn("owner@example.test", "owner");
    const html =
      '<p onclick="x()">Words <a href="javascript:alert(1)">link</a></p><script>alert(1)</script><iframe src="https://evil.test"></iframe><div class="subscription-widget-wrap">Subscribe</div>';
    const body = (await (await send(app, post({ html }), { cookie })).json()) as {
      data: { postId: string };
    };
    const [saved] = await db().select().from(posts).where(eq(posts.id, body.data.postId));
    expect(saved?.content).toBe(
      '{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"Words link"}]}]}',
    );
  });

  it("keeps a published post a draft, and takes a title that is too long, or none", async () => {
    const app = createApp({ importFetch: asFetch(fakeFetch()) });
    const cookie = await signIn("owner@example.test", "owner");
    const long = await send(
      app,
      post({ sourceId: "1.a", slug: "a", title: "T".repeat(500), subtitle: "S".repeat(900) }),
      { cookie },
    );
    expect(long.status).toBe(201);
    const none = await send(app, post({ sourceId: "2.b", slug: "b", title: "   " }), { cookie });
    expect(none.status).toBe(201);
    const rows = await db().select().from(posts);
    expect(rows.map((row) => row.title.length).sort((a, b) => a - b)).toEqual([8, 200]);
    expect(rows.find((row) => row.title === "Untitled")).toBeTruthy();
    expect(rows.find((row) => row.subtitle.length > 0)?.subtitle).toHaveLength(300);
    expect(rows.every((row) => row.status === "draft")).toBe(true);
  });

  it("uses the old address when it is free, and the next free one when it is not", async () => {
    const app = createApp({ importFetch: asFetch(fakeFetch()) });
    const cookie = await signIn("owner@example.test", "owner");
    await send(app, post({ sourceId: "1.x", slug: "same-slug" }), { cookie });
    await send(app, post({ sourceId: "2.y", slug: "same-slug" }), { cookie });
    await send(app, post({ sourceId: "3.z", slug: "", title: "From the title" }), { cookie });
    await send(app, post({ sourceId: "4.w", slug: "api" }), { cookie });
    const slugs = (await db().select().from(posts)).map((row) => row.slug).sort();
    expect(slugs).toEqual(["api-2", "from-the-title", "same-slug", "same-slug-2"]);
  });

  it("refuses a bad body with a plain message", async () => {
    const app = createApp({ importFetch: asFetch(fakeFetch()) });
    const cookie = await signIn("owner@example.test", "owner");
    for (const [body, field] of [
      [{ ...post(), html: undefined }, "html"],
      [{ ...post(), sourceId: "" }, "sourceId"],
      [{ ...post(), extra: 1 }, null],
      [{ ...post(), html: "x".repeat(MAX_HTML_LENGTH + 1) }, "html"],
      ["not json", null],
    ] as const) {
      const res = await send(app, body, { cookie });
      expect(res.status).toBe(400);
      const error = ((await res.json()) as { error: { code: string; field: string | null } }).error;
      expect(error.code).toBe("invalid_input");
      expect(error.field).toBe(field);
    }
    expect(await db().select().from(posts)).toHaveLength(0);
  });

  it("says so when the saved text would be too long", async () => {
    const app = createApp({ importFetch: asFetch(fakeFetch()) });
    const cookie = await signIn("owner@example.test", "owner");
    const html = Array.from({ length: 1500 }, () => `<p>${"w".repeat(900)}</p>`).join("");
    const res = await send(app, post({ html }), { cookie });
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe("invalid_input");
  });

  it("is for the owner only: an editor, a key and a signed-out call are refused", async () => {
    const fetchFn = fakeFetch();
    const app = createApp({ importFetch: asFetch(fetchFn) });
    const editor = await signIn("editor@example.test", "editor");
    const key = await createAgentKey(db(), owner, {
      name: "Writer",
      scopes: ["drafts:write", "media:write"],
    });
    expect((await send(app, post(), { cookie: editor })).status).toBe(403);
    expect((await send(app, post(), { authorization: `Bearer ${key.secret}` })).status).toBe(401);
    expect((await send(app, post(), {})).status).toBe(401);
    expect(await db().select().from(posts)).toHaveLength(0);
    expect(fetchFn).not.toHaveBeenCalled();
  });
});

describe("the service layer, called without the route", () => {
  const editor = { type: "user", id: "usr_00000000000000000000000b", role: "editor" } as const;
  const key = {
    type: "agent_key",
    id: "key_000000000000000000000001",
    scopes: ["drafts:write"],
  } as const;

  it("refuses everyone but the owner", async () => {
    for (const actor of [editor, key, { type: "system" } as const]) {
      expect(() => assertCanImport(actor)).toThrow();
      await expect(findImportedDraft(db(), actor, "substack:1")).rejects.toMatchObject({
        code: "not_allowed",
      });
      await expect(
        importDraft(db(), actor, { sourceKey: "substack:1", title: "T" }),
      ).rejects.toMatchObject({ code: "not_allowed" });
    }
    expect(await db().select().from(posts)).toHaveLength(0);
    expect(() => assertCanImport(owner)).not.toThrow();
  });

  it("makes only drafts", async () => {
    const { post: made } = await importDraft(db(), owner, {
      sourceKey: "substack:9",
      title: "Draft only",
    });
    expect(made.status).toBe("draft");
    expect(await findImportedDraft(db(), owner, "substack:9")).toBe(made.id);
    expect(await findImportedDraft(db(), owner, "substack:10")).toBeNull();
  });
});
