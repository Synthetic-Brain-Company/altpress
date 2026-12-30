import { env } from "cloudflare:test";
import type { ModelInput, ModelProvider } from "@altpress/agents";
import { createAuth } from "@altpress/auth";
import {
  checkLinks,
  createAgentKey,
  MAX_CHECKED_LINKS,
  saveImportedRedirect,
} from "@altpress/core";
import { activityEntries, createDb, eq, posts, user } from "@altpress/db";
import { createTestOutbox } from "@altpress/email";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { resetDatabase } from "./migrate";

const BASE_URL = "http://localhost:8787";
const AUTH_SECRET = "made-up-test-secret-that-is-long-enough-123456";
const MASTER_KEY = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
const testEnv = { ...env, SITE_URL: BASE_URL, BETTER_AUTH_SECRET: AUTH_SECRET, MASTER_KEY };
const db = () => createDb(env.DB);
const MODEL = "@cf/openai/gpt-oss-20b";

async function signIn(email: string, role: "owner" | "editor" | "author") {
  await db().insert(user).values({ name: "Example Person", email, emailVerified: true, role });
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
  expect(cookie).not.toBe("");
  return cookie;
}

let modelText: string;
let modelCalls: ModelInput[];
let modelFails: boolean;

/** Every request the link check made, so a test can look at what was asked and how. */
let asked: { url: string; method: string; init: RequestInit }[];

/** A made-up internet. The host name says how the site answers. */
const fakeFetch: typeof fetch = async (input, init) => {
  const url = new URL(String(input));
  const method = init?.method ?? "GET";
  asked.push({ url: url.href, method, init: init ?? {} });
  const reply = (status: number, headers: Record<string, string> = {}) =>
    new Response(null, { status, headers });
  switch (url.hostname) {
    case "good.example.com":
      return reply(200);
    case "nohead.example.com":
      return method === "HEAD" ? reply(405) : reply(206);
    case "gone.example.com":
      return reply(404);
    case "removed.example.com":
      return reply(410);
    case "ftp.example.com":
      return reply(302, { location: "ftp://files.example.com/x" });
    case "error.example.com":
      return reply(500);
    case "blocked.example.com":
      return reply(403);
    case "moved.example.com":
      return url.pathname === "/old" ? reply(301, { location: "/new" }) : reply(200);
    case "loop.example.com":
      return reply(302, { location: "https://loop.example.com/" });
    case "nolocation.example.com":
      return reply(302);
    case "sneaky.example.com":
      return reply(302, { location: "http://169.254.169.254/latest/meta-data/" });
    case "slow.example.com":
      throw Object.assign(new Error("The operation timed out."), { name: "TimeoutError" });
    default:
      throw new TypeError("Network connection lost.");
  }
};

function app() {
  return createApp({
    newsletter: {
      linkFetch: fakeFetch,
      model: (): ModelProvider => ({
        model: MODEL,
        async generate(input) {
          modelCalls.push(input);
          if (modelFails) throw new Error("the model is down");
          return { text: modelText, tokensIn: 1000, tokensOut: 500 };
        },
      }),
    },
  });
}

function call(
  method: "GET" | "POST" | "PATCH" | "DELETE",
  path: string,
  init: { cookie?: string; bearer?: string; body?: unknown; headers?: Record<string, string> } = {},
) {
  const headers: Record<string, string> = { ...init.headers };
  if (init.cookie) headers.cookie = init.cookie;
  if (init.bearer) headers.authorization = `Bearer ${init.bearer}`;
  if (init.body !== undefined) headers["content-type"] = "application/json";
  return app().request(
    `${BASE_URL}/api/v1${path}`,
    {
      method,
      headers,
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    },
    testEnv,
  );
}
const letters = (method: "GET" | "POST" | "DELETE", init = {}, path = "") =>
  call(method, `/newsletter-drafts${path}`, init);

const goodAnswer = JSON.stringify({
  title: "This week: fees and bridges",
  subtitle: "Two stories worth your time",
  intro: "Hello.\n\nHere is what we wrote.",
  items: [
    { n: 1, blurb: "The fee is small and fixed." },
    { n: 2, blurb: "The bridge is open again." },
  ],
  outro: "See you next week.",
  subjects: ["One", "Two", "Three", "Four", "Five"],
  previews: ["Preview one", "Preview two", "Preview three"],
});

let ownerCookie: string;
let editorCookie: string;
beforeEach(async () => {
  await resetDatabase();
  modelCalls = [];
  modelText = goodAnswer;
  modelFails = false;
  asked = [];
  ownerCookie = await signIn("owner@example.com", "owner");
  editorCookie = await signIn("editor@example.com", "editor");
});

function doc(text: string) {
  return { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] };
}

async function makePost(title: string, text: string) {
  const res = await call("POST", "/posts", {
    cookie: ownerCookie,
    body: { title, content: doc(text) },
  });
  expect(res.status).toBe(201);
  return ((await res.json()) as { id: string }).id;
}

const OWNER = { type: "user", id: "usr_00000000000000000000000a", role: "owner" } as const;

/** Writes one letter. Its draft post links to the source post, at `/<slug>`. */
async function makeLetter() {
  const source = await makePost("The UPI fee", "The fee is small.");
  const res = await letters("POST", { cookie: ownerCookie, body: { postIds: [source] } });
  expect(res.status).toBe(201);
  const { draft } = (await res.json()) as { draft: { id: string; postId: string } };
  const [src] = await db().select({ slug: posts.slug }).from(posts).where(eq(posts.id, source));
  return { id: draft.id, postId: draft.postId, source, slug: src?.slug ?? "" };
}

async function publish(postId: string) {
  await db()
    .update(posts)
    .set({ status: "published", publishedAt: new Date() })
    .where(eq(posts.id, postId));
}

/** Gives the letter's post a text with exactly these links. */
async function setLinks(postId: string, hrefs: string[]) {
  const content = {
    type: "doc",
    content: [
      {
        type: "paragraph",
        content: hrefs.map((href) => ({
          type: "text",
          text: "Link",
          marks: [{ type: "link", attrs: { href } }],
        })),
      },
    ],
  };
  await db()
    .update(posts)
    .set({ content: JSON.stringify(content) })
    .where(eq(posts.id, postId));
}

interface Found {
  checkedAt: string;
  total: number;
  truncated: boolean;
  links: { url: string; status: string; code: number | null; note: string }[];
}

const check = (id: string, init: { cookie?: string; bearer?: string } = {}) =>
  letters("POST", { ...init, body: {} }, `/${id}/link-check`);

async function run(id: string, hrefs?: string[], postId?: string) {
  if (hrefs && postId) await setLinks(postId, hrefs);
  const res = await check(id, { cookie: ownerCookie });
  expect(res.status).toBe(200);
  return (await res.json()) as Found;
}
const statusOf = (found: Found, url: string) => found.links.find((l) => l.url === url);

describe("POST /api/v1/newsletter-drafts/{id}/link-check", () => {
  it("looks up the letter's own links in the database: a post that is not live is broken", async () => {
    const letter = await makeLetter();
    const found = await run(letter.id);
    const link = statusOf(found, `/${letter.slug}`);
    expect(link).toMatchObject({ status: "broken", code: 404 });
    expect(link?.note).toContain("No live post has this address");
    expect(asked).toHaveLength(0);
  });

  it("says a link to a live post is fine, with no request to the network", async () => {
    const letter = await makeLetter();
    await publish(letter.source);
    const found = await run(letter.id);
    expect(statusOf(found, `/${letter.slug}`)).toMatchObject({
      status: "ok",
      note: "A live post on your site.",
    });
    expect(asked).toHaveLength(0);
  });

  it("looks up an address with the full site address the same way, and the home page", async () => {
    const letter = await makeLetter();
    await publish(letter.source);
    const full = `${BASE_URL}/${letter.slug}`;
    const found = await run(letter.id, [full, `${BASE_URL}/`, "/"], letter.postId);
    expect(found.links.map((l) => l.status)).toEqual(["ok", "ok", "ok"]);
    expect(asked).toHaveLength(0);
  });

  it("is broken for a post in the trash or still a draft or scheduled", async () => {
    const letter = await makeLetter();
    await publish(letter.source);
    await db().update(posts).set({ deletedAt: new Date() }).where(eq(posts.id, letter.source));
    expect((await run(letter.id)).links[0]).toMatchObject({ status: "broken", code: 404 });
    await db()
      .update(posts)
      .set({ deletedAt: null, status: "scheduled" })
      .where(eq(posts.id, letter.source));
    expect((await run(letter.id)).links[0]?.status).toBe("broken");
  });

  it("counts an old address that was kept for a live post", async () => {
    const letter = await makeLetter();
    await publish(letter.source);
    await saveImportedRedirect(db(), OWNER, letter.source, "/2020/old-address");
    const found = await run(letter.id, ["/2020/old-address", "/old-address-two"], letter.postId);
    expect(found.links[0]?.status).toBe("skipped");
    await saveImportedRedirect(db(), OWNER, letter.source, "/old-address-two");
    const again = await run(letter.id, ["/old-address-two"], letter.postId);
    expect(again.links[0]).toMatchObject({
      status: "ok",
      note: "An old address. It leads to a live post.",
    });
  });

  it("does not check other pages of the site, and says so", async () => {
    const letter = await makeLetter();
    const found = await run(letter.id, ["/tag/fees", "/a/b"], letter.postId);
    expect(found.links.map((l) => l.status)).toEqual(["skipped", "skipped"]);
    expect(found.links[0]?.note).toContain("looks up posts by address only");
    expect(asked).toHaveLength(0);
  });

  it("asks other sites and tells working, missing, error, blocked and unreachable links apart", async () => {
    const letter = await makeLetter();
    const urls = [
      "https://good.example.com/a",
      "https://gone.example.com/a",
      "https://error.example.com/a",
      "https://blocked.example.com/a",
      "https://slow.example.com/a",
      "https://dead.example.com/a",
    ];
    const found = await run(letter.id, urls, letter.postId);
    expect(found.links[2]?.note).toBe("The site has an error.");
    expect(found.links[3]?.note).toContain("did not let the check look");
    expect(found.links.map((l) => [l.status, l.code])).toEqual([
      ["ok", 200],
      ["broken", 404],
      ["broken", 500],
      ["unsure", 403],
      ["unreachable", null],
      ["unreachable", null],
    ]);
    expect(found.links[4]?.note).toContain("took too long");
    expect(found.links[5]?.note).toContain("could not be reached");
  });

  it("says a page that was removed on purpose (410) is not found", async () => {
    const letter = await makeLetter();
    const found = await run(letter.id, ["https://removed.example.com/a"], letter.postId);
    expect(found.links[0]).toMatchObject({
      status: "broken",
      code: 410,
      note: "The page was not found.",
    });
  });

  it("does not follow a redirect to an address that is not a web address", async () => {
    const letter = await makeLetter();
    const found = await run(letter.id, ["https://ftp.example.com/a"], letter.postId);
    expect(found.links[0]).toMatchObject({ status: "unsure", code: 302 });
    expect(asked.map((a) => new URL(a.url).hostname)).toEqual(["ftp.example.com"]);
  });

  it("tries a GET when a site refuses HEAD", async () => {
    const letter = await makeLetter();
    const found = await run(letter.id, ["https://nohead.example.com/a"], letter.postId);
    expect(found.links[0]).toMatchObject({ status: "ok", code: 206 });
    expect(asked.map((a) => a.method)).toEqual(["HEAD", "GET"]);
    expect(new Headers(asked[1]?.init.headers).get("range")).toBe("bytes=0-0");
  });

  it("follows a redirect to a working page and says where it went", async () => {
    const letter = await makeLetter();
    const found = await run(letter.id, ["https://moved.example.com/old"], letter.postId);
    expect(found.links[0]).toMatchObject({ status: "ok", code: 200 });
    expect(found.links[0]?.note).toContain("https://moved.example.com/new");
  });

  it("gives up on a loop, and on a redirect with no address", async () => {
    const letter = await makeLetter();
    const found = await run(
      letter.id,
      ["https://loop.example.com/", "https://nolocation.example.com/"],
      letter.postId,
    );
    expect(found.links.map((l) => l.status)).toEqual(["broken", "broken"]);
    expect(found.links[0]?.note).toContain("too many times");
    expect(found.links[1]?.note).toContain("no address");
    expect(asked.filter((a) => a.url === "https://loop.example.com/")).toHaveLength(4);
  });

  it("never opens an address inside a private network, not even by a redirect", async () => {
    const letter = await makeLetter();
    const urls = [
      "http://127.0.0.1/",
      "http://10.0.0.5/admin",
      "http://[::1]/",
      "http://2130706433/",
      "https://localhost/",
      "https://printer.local/",
      "https://intranet/",
      "https://good.example.com:8443/",
      "https://name:secret@good.example.com/",
      "https://sneaky.example.com/",
    ];
    const found = await run(letter.id, urls, letter.postId);
    expect(found.links.slice(0, 9).every((l) => l.status === "skipped")).toBe(true);
    const why = found.links.map((l) => l.note);
    for (const at of [0, 1, 2, 3]) expect(why[at]).toContain("address of numbers");
    for (const at of [4, 5, 6]) expect(why[at]).toContain("inside a private network");
    expect(why[7]).toContain("port");
    expect(why[8]).toContain("name and password");
    expect(found.links[9]).toMatchObject({ status: "unsure", code: 302 });
    expect(asked.map((a) => new URL(a.url).hostname)).toEqual(["sneaky.example.com"]);
  });

  it("does not check email links or links inside the page", async () => {
    const letter = await makeLetter();
    const found = await run(letter.id, ["mailto:a@example.com", "#top"], letter.postId);
    expect(found.links.map((l) => l.status)).toEqual(["skipped", "skipped"]);
    expect(found.links[0]?.note).toBe("Email links are not checked.");
    expect(found.links[1]?.note).toContain("A link inside the page");
    expect(asked).toHaveLength(0);
  });

  it("sends no cookie, no key and no login, and never follows a redirect on its own", async () => {
    const letter = await makeLetter();
    await run(letter.id, ["https://good.example.com/a"], letter.postId);
    expect(asked).toHaveLength(1);
    const init = asked[0]?.init ?? {};
    const headers = new Headers(init.headers);
    expect(headers.get("cookie")).toBeNull();
    expect(headers.get("authorization")).toBeNull();
    expect(headers.get("user-agent")).toContain("AltPress");
    expect(init.redirect).toBe("manual");
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(JSON.stringify(asked)).not.toContain("session");
  });

  it("asks each address once and checks at most 30", async () => {
    const letter = await makeLetter();
    const urls = Array.from({ length: 35 }, (_, i) => `https://good.example.com/page-${i}`);
    const found = await run(letter.id, [...urls, urls[0] as string], letter.postId);
    expect(found.total).toBe(35);
    expect(found.truncated).toBe(true);
    expect(found.links).toHaveLength(MAX_CHECKED_LINKS);
    expect(asked).toHaveLength(MAX_CHECKED_LINKS);
    expect(found.links.map((l) => l.url)).toEqual(urls.slice(0, MAX_CHECKED_LINKS));
  });

  it("asks each address once even when the caller lists it twice", async () => {
    const letter = await makeLetter();
    const check = await checkLinks(
      db(),
      OWNER,
      letter.postId,
      ["https://good.example.com/a", "https://good.example.com/a", "/x", "/x"],
      { origin: BASE_URL, fetcher: fakeFetch },
    );
    expect(check.total).toBe(2);
    expect(check.links.map((l) => l.url)).toEqual(["https://good.example.com/a", "/x"]);
    expect(asked).toHaveLength(1);
  });

  it("is not truncated for a short list", async () => {
    const letter = await makeLetter();
    const found = await run(letter.id, ["https://good.example.com/a"], letter.postId);
    expect(found).toMatchObject({ total: 1, truncated: false });
    expect(Number.isNaN(Date.parse(found.checkedAt))).toBe(false);
  });

  it("gives an empty list for a letter with no links", async () => {
    const letter = await makeLetter();
    const found = await run(letter.id, [], letter.postId);
    expect(found).toMatchObject({ total: 0, truncated: false, links: [] });
  });

  it("writes an entry with the person and the counts, and no address", async () => {
    const letter = await makeLetter();
    await run(
      letter.id,
      ["https://good.example.com/a", "https://gone.example.com/a", "#top"],
      letter.postId,
    );
    const entries = (await db().select().from(activityEntries)).filter(
      (entry) => entry.action === "newsletter.links_checked",
    );
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      actorType: "user",
      targetType: "post",
      targetId: letter.postId,
    });
    expect(JSON.parse(entries[0]?.details ?? "{}")).toEqual({
      checked: 3,
      broken: 1,
      unsure: 0,
      unreachable: 0,
      skipped: 1,
    });
    expect(JSON.stringify(entries[0])).not.toContain("example.com");
  });

  it("changes nothing in the letter or its post", async () => {
    const letter = await makeLetter();
    await setLinks(letter.postId, ["https://gone.example.com/a"]);
    const before = await db().select().from(posts).where(eq(posts.id, letter.postId));
    await check(letter.id, { cookie: ownerCookie });
    const after = await db().select().from(posts).where(eq(posts.id, letter.postId));
    expect(after).toEqual(before);
  });

  it("lets an editor do it, and turns a key and a visitor away without a request", async () => {
    const letter = await makeLetter();
    await setLinks(letter.postId, ["https://good.example.com/a"]);
    const key = await createAgentKey(db(), OWNER, {
      name: "A key",
      scopes: ["posts:read", "drafts:write"],
    });
    expect((await check(letter.id, { cookie: editorCookie })).status).toBe(200);
    asked = [];
    expect((await check(letter.id, { bearer: key.secret })).status).toBe(401);
    expect((await check(letter.id)).status).toBe(401);
    expect(asked).toHaveLength(0);
  });

  it("answers 404 for a letter that does not exist or is deleted", async () => {
    const letter = await makeLetter();
    await setLinks(letter.postId, ["https://good.example.com/a"]);
    expect((await check("ndr_doesnotexist0000000000000", { cookie: ownerCookie })).status).toBe(
      404,
    );
    await letters("DELETE", { cookie: ownerCookie }, `/${letter.id}`);
    expect((await check(letter.id, { cookie: ownerCookie })).status).toBe(404);
    expect(asked).toHaveLength(0);
  });
});
