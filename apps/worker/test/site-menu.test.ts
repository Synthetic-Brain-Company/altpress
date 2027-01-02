import { env } from "cloudflare:test";
import { createAuth } from "@altpress/auth";
import { createDb, posts, user } from "@altpress/db";
import { createTestOutbox } from "@altpress/email";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { resetDatabase } from "./migrate";

// The site menu (D-168): which pages show in the header of the public site.
const BASE_URL = "http://localhost:8787";
const AUTH_SECRET = "made-up-test-secret-that-is-long-enough-123456";
const MASTER_KEY = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
const OWNER_ID = "usr_00000000000000000000000a";
const testEnv = { ...env, SITE_URL: BASE_URL, BETTER_AUTH_SECRET: AUTH_SECRET, MASTER_KEY };
const db = () => createDb(env.DB);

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

let counter = 0;
async function addPost(
  slug: string,
  over: Partial<{ kind: "post" | "page"; status: "draft" | "published"; deleted: boolean }> = {},
) {
  counter += 1;
  await db()
    .insert(posts)
    .values({
      id: `pst_${String(counter).padStart(24, "0")}`,
      title: `Title of ${slug}`,
      slug,
      content: JSON.stringify({ type: "doc", content: [] }),
      kind: over.kind ?? "page",
      status: over.status ?? "published",
      createdByType: "user",
      createdById: OWNER_ID,
      publishedAt: (over.status ?? "published") === "published" ? new Date() : null,
      deletedAt: over.deleted ? new Date() : null,
    });
}

const settings = (method: "GET" | "PATCH", cookie: string, body?: unknown) =>
  createApp().request(
    `${BASE_URL}/api/v1/settings`,
    {
      method,
      headers: { cookie, ...(body === undefined ? {} : { "content-type": "application/json" }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    },
    testEnv,
  );
const saveMenu = (cookie: string, items: unknown) => settings("PATCH", cookie, { menu: { items } });
const preferences = async () =>
  (await createApp().request(`${BASE_URL}/preferences`, {}, testEnv)).text();

let cookie: string;

beforeEach(async () => {
  await resetDatabase();
  counter = 0;
  cookie = await signIn("owner@example.com", "owner");
});

describe("GET /api/v1/settings: menu", () => {
  it("starts with no items and lists the published pages that can be chosen", async () => {
    await addPost("about");
    await addPost("contact");
    await addPost("a-draft-page", { status: "draft" });
    await addPost("a-post", { kind: "post" });
    await addPost("gone", { deleted: true });
    const body = (await (await settings("GET", cookie)).json()) as {
      menu: { items: unknown[]; pages: { slug: string; title: string }[] };
    };
    expect(body.menu.items).toEqual([]);
    expect(body.menu.pages.map((page) => page.slug).sort()).toEqual(["about", "contact"]);
    expect(body.menu.pages[0]).toHaveProperty("title");
  });
});

describe("PATCH /api/v1/settings: menu", () => {
  it("saves the items in the order sent and answers with them", async () => {
    await addPost("about");
    await addPost("contact");
    const res = await saveMenu(cookie, [
      { label: "Get in touch", slug: "contact" },
      { label: "About", slug: "about" },
    ]);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { menu: { items: unknown[] } };
    expect(body.menu.items).toEqual([
      { label: "Get in touch", slug: "contact" },
      { label: "About", slug: "about" },
    ]);
    const again = (await (await settings("GET", cookie)).json()) as { menu: { items: unknown[] } };
    expect(again.menu.items).toEqual(body.menu.items);
  });

  it("trims a label and can empty the menu", async () => {
    await addPost("about");
    const saved = (await (
      await saveMenu(cookie, [{ label: "  About  ", slug: "about" }])
    ).json()) as {
      menu: { items: { label: string }[] };
    };
    expect(saved.menu.items[0]?.label).toBe("About");
    const emptied = (await (await saveMenu(cookie, [])).json()) as { menu: { items: unknown[] } };
    expect(emptied.menu.items).toEqual([]);
  });

  it("refuses a page that is not published, a post, and a slug nobody has", async () => {
    await addPost("a-draft-page", { status: "draft" });
    await addPost("a-post", { kind: "post" });
    for (const slug of ["a-draft-page", "a-post", "nothing"]) {
      const res = await saveMenu(cookie, [{ label: "X", slug }]);
      expect(res.status, slug).toBe(400);
      const body = (await res.json()) as { error: { code: string; message: string } };
      expect(body.error.code).toBe("invalid_input");
      expect(body.error.message).toContain("published page");
    }
  });

  it("refuses an empty label, a long label, a line break, the same page twice and 7 items", async () => {
    await addPost("about");
    const cases: unknown[][] = [
      [{ label: "  ", slug: "about" }],
      [{ label: "x".repeat(31), slug: "about" }],
      [{ label: "Two\nlines", slug: "about" }],
      [
        { label: "A", slug: "about" },
        { label: "B", slug: "about" },
      ],
      Array.from({ length: 7 }, (_, index) => ({ label: `Item ${index}`, slug: "about" })),
    ];
    for (const items of cases) {
      expect((await saveMenu(cookie, items)).status).toBe(400);
    }
    const unknown = await settings("PATCH", cookie, {
      menu: { items: [{ label: "A", slug: "about", url: "https://x.test" }] },
    });
    expect(unknown.status).toBe(400);
  });

  it("is for the owner only", async () => {
    await addPost("about");
    const editor = await signIn("editor@example.com", "editor");
    const res = await saveMenu(editor, [{ label: "About", slug: "about" }]);
    expect([401, 403, 404]).toContain(res.status);
    const list = (await (await settings("GET", cookie)).json()) as { menu: { items: unknown[] } };
    expect(list.menu.items).toEqual([]);
  });
});

describe("the menu on the public site", () => {
  it("shows the chosen pages in the header, in order, with their labels", async () => {
    await addPost("about");
    await addPost("contact");
    await saveMenu(cookie, [
      { label: "Get in <touch>", slug: "contact" },
      { label: "About", slug: "about" },
    ]);
    const html = await preferences();
    const header = html.slice(html.indexOf('<header class="site">'), html.indexOf("</header>"));
    expect(header).toContain('<a href="/contact">Get in &#60;touch&#62;</a>');
    expect(header.indexOf("/contact")).toBeLessThan(header.indexOf("/about"));
    expect(header).not.toContain("Get in <touch>");
  });

  it("drops a page that is no longer published, without a dead link", async () => {
    await addPost("about");
    await saveMenu(cookie, [{ label: "About", slug: "about" }]);
    expect(await preferences()).toContain('<a href="/about">About</a>');
    await db().delete(posts);
    expect(await preferences()).not.toContain('href="/about"');
  });

  it("has no extra links when the menu is empty", async () => {
    const html = await preferences();
    expect(html).toContain('<a href="/search">Search</a>');
    expect(html).not.toContain('href="/about"');
  });
});

describe("POST /api/v1/posts with a kind", () => {
  const create = (body: unknown) =>
    createApp().request(
      `${BASE_URL}/api/v1/posts`,
      {
        method: "POST",
        headers: { cookie, "content-type": "application/json" },
        body: JSON.stringify(body),
      },
      testEnv,
    );

  it("makes a draft page when kind is page", async () => {
    const res = await create({ title: "About us", kind: "page" });
    expect(res.status).toBe(201);
    const body = (await res.json()) as { kind: string; status: string };
    expect(body).toMatchObject({ kind: "page", status: "draft" });
  });

  it("still makes a post when kind is left out or is post", async () => {
    expect(((await (await create({ title: "One" })).json()) as { kind: string }).kind).toBe("post");
    expect(
      ((await (await create({ title: "Two", kind: "post" })).json()) as { kind: string }).kind,
    ).toBe("post");
  });

  it("refuses any other kind", async () => {
    const res = await create({ title: "Three", kind: "newsletter" });
    expect(res.status).toBe(400);
  });
});
