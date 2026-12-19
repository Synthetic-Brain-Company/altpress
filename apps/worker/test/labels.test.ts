import { env } from "cloudflare:test";
import { createAuth } from "@altpress/auth";
import {
  type Actor,
  createAgentKey,
  createCategory,
  createDraft,
  createTag,
  deleteCategory,
  deleteTag,
  findRenamedSlug,
  listPublicTerms,
  publishPost,
  readContentVersion,
  renameCategory,
  renameTag,
  searchPublishedPosts,
  updatePost,
} from "@altpress/core";
import {
  activityEntries,
  categories,
  createDb,
  eq,
  posts,
  postTags,
  tags,
  termRedirects,
  user,
} from "@altpress/db";
import { createTestOutbox } from "@altpress/email";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { llmsText, sitemapXml } from "../src/reader";
import { resetDatabase } from "./migrate";

const BASE_URL = "http://localhost:8787";
const AUTH_SECRET = "made-up-test-secret-that-is-long-enough-123456";
const MASTER_KEY = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
const testEnv = { ...env, SITE_URL: BASE_URL, BETTER_AUTH_SECRET: AUTH_SECRET, MASTER_KEY };
const db = () => createDb(env.DB);
const owner: Actor = { type: "user", id: "usr_00000000000000000000000a", role: "owner" };

beforeEach(resetDatabase);

async function signIn(email: string, role: "owner" | "editor" | "author" | "reader") {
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

type Who = { cookie?: string; bearer?: string };

async function call(method: string, path: string, who: Who, body?: unknown) {
  const headers: Record<string, string> = {};
  if (who.cookie) headers.cookie = who.cookie;
  if (who.bearer) headers.authorization = `Bearer ${who.bearer}`;
  if (body !== undefined) headers["content-type"] = "application/json";
  return createApp().request(
    `${BASE_URL}/api/v1${path}`,
    { method, headers, body: body === undefined ? undefined : JSON.stringify(body) },
    testEnv,
  );
}

interface Term {
  id: string;
  name: string;
  slug: string;
}

const KINDS = ["tag", "category"] as const;
type Kind = (typeof KINDS)[number];
const base = (kind: Kind) => (kind === "tag" ? "/tags" : "/categories");

async function make(kind: Kind, name: string): Promise<Term> {
  const made =
    kind === "tag"
      ? (await createTag(db(), owner, name)).tag
      : (await createCategory(db(), owner, name)).category;
  return made;
}

/** A post with the term. Live or a draft. */
async function post(kind: Kind, term: Term, title: string, live: boolean) {
  const { post: made } = await createDraft(db(), owner, {
    title,
    ...(kind === "tag" ? { tags: [term.name] } : {}),
  });
  if (kind === "category") await updatePost(db(), owner, made.id, { categoryId: term.id });
  if (live) await publishPost(db(), owner, made.id);
  return made;
}

const patch = (who: Who, kind: Kind, id: string, body: unknown) =>
  call("PATCH", `${base(kind)}/${id}`, who, body);
const remove = (who: Who, kind: Kind, id: string) => call("DELETE", `${base(kind)}/${id}`, who);
const redirects = () => db().select().from(termRedirects);

describe.each(KINDS)("renaming a %s", (kind) => {
  it("changes the name and the address, and the old address leads to the new one", async () => {
    const who = { cookie: await signIn("owner@example.com", "owner") };
    const term = await make(kind, "Home loans");
    const res = await patch(who, kind, term.id, { name: "  Mortgage   help " });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ id: term.id, name: "Mortgage help", slug: "mortgage-help" });
    const list = (await (await call("GET", base(kind), who)).json()) as { data: Term[] };
    expect(list.data.map((item) => [item.name, item.slug])).toEqual([
      ["Mortgage help", "mortgage-help"],
    ]);
    expect(await findRenamedSlug(db(), kind, "home-loans")).toBe("mortgage-help");
    expect(await findRenamedSlug(db(), kind, "mortgage-help")).toBeNull();
    expect(await findRenamedSlug(db(), kind, "x".repeat(500))).toBeNull();
    expect((await redirects()).map((row) => [row.kind, row.oldSlug, row.termId])).toEqual([
      [kind, "home-loans", term.id],
    ]);
  });

  it("keeps the address when only the spelling changes, and makes no redirect", async () => {
    const who = { cookie: await signIn("owner@example.com", "owner") };
    const term = await make(kind, "home loans");
    const res = await patch(who, kind, term.id, { name: "Home Loans" });
    expect(await res.json()).toEqual({ id: term.id, name: "Home Loans", slug: "home-loans" });
    expect(await redirects()).toHaveLength(0);
    const entries = await db()
      .select()
      .from(activityEntries)
      .where(eq(activityEntries.action, `${kind}.renamed`));
    expect(JSON.parse(entries[0]?.details ?? "{}")).toMatchObject({ addressChanged: false });
  });

  it("writes the change in the activity log with no name in it", async () => {
    const who = { cookie: await signIn("owner@example.com", "owner") };
    const term = await make(kind, "Secretive");
    await patch(who, kind, term.id, { name: "Hidden away" });
    const entries = await db()
      .select()
      .from(activityEntries)
      .where(eq(activityEntries.action, `${kind}.renamed`));
    expect(entries).toHaveLength(1);
    expect(entries[0]?.targetId).toBe(term.id);
    expect(JSON.parse(entries[0]?.details ?? "{}")).toEqual({ addressChanged: true, livePosts: 0 });
    expect(JSON.stringify(entries)).not.toContain("Hidden");
  });

  it("refuses a name that another one has, a bad name and an unknown ID, and changes nothing", async () => {
    const who = { cookie: await signIn("owner@example.com", "owner") };
    const one = await make(kind, "One");
    await make(kind, "Two");
    const taken = await patch(who, kind, one.id, { name: "two" });
    expect(taken.status).toBe(409);
    expect(await taken.json()).toMatchObject({ error: { code: "conflict", field: "name" } });
    for (const bad of [
      {},
      { name: "" },
      { name: "!!" },
      { name: "x".repeat(41) },
      { name: 5 },
      { name: "ok", extra: 1 },
    ]) {
      expect((await patch(who, kind, one.id, bad)).status, JSON.stringify(bad)).toBe(400);
    }
    const prefix = kind === "tag" ? "tag" : "cat";
    expect((await patch(who, kind, `${prefix}_${"a".repeat(24)}`, { name: "Fine" })).status).toBe(
      404,
    );
    const list = (await (await call("GET", base(kind), who)).json()) as { data: Term[] };
    expect(list.data.map((item) => item.name)).toEqual(["One", "Two"]);
    expect(await redirects()).toHaveLength(0);
  });

  it("follows a chain of renames to the newest address, and a rename back clears its redirect", async () => {
    const who = { cookie: await signIn("owner@example.com", "owner") };
    const term = await make(kind, "Alpha");
    await patch(who, kind, term.id, { name: "Beta" });
    await patch(who, kind, term.id, { name: "Gamma" });
    expect(await findRenamedSlug(db(), kind, "alpha")).toBe("gamma");
    expect(await findRenamedSlug(db(), kind, "beta")).toBe("gamma");
    await patch(who, kind, term.id, { name: "Alpha" });
    expect(await findRenamedSlug(db(), kind, "alpha")).toBeNull();
    expect(await findRenamedSlug(db(), kind, "beta")).toBe("alpha");
    expect(await findRenamedSlug(db(), kind, "gamma")).toBe("alpha");
  });

  it("does not hide a new one that takes an old address", async () => {
    const who = { cookie: await signIn("owner@example.com", "owner") };
    const term = await make(kind, "Old name");
    await patch(who, kind, term.id, { name: "New name" });
    expect(await findRenamedSlug(db(), kind, "old-name")).toBe("new-name");
    await make(kind, "Old name");
    expect(await findRenamedSlug(db(), kind, "old-name")).toBeNull();
  });

  it("raises the content version when a live post has it, and not for a draft", async () => {
    const who = { cookie: await signIn("owner@example.com", "owner") };
    const drafty = await make(kind, "Drafty");
    await post(kind, drafty, "Only a draft", false);
    const before = await readContentVersion(db());
    await patch(who, kind, drafty.id, { name: "Drafty two" });
    expect(await readContentVersion(db())).toBe(before);
    const lively = await make(kind, "Lively");
    await post(kind, lively, "Live post", true);
    const live = await readContentVersion(db());
    await patch(who, kind, lively.id, { name: "Lively two" });
    expect(await readContentVersion(db())).toBe(live + 1);
  });
});

describe.each(KINDS)("deleting a %s", (kind) => {
  it("removes the label only: the posts stay, live and draft, and lose it", async () => {
    const who = { cookie: await signIn("owner@example.com", "owner") };
    const doomed = await make(kind, "Doomed");
    const other = await make(kind, "Other");
    const live = await post(kind, doomed, "Live one", true);
    const draft = await post(kind, doomed, "Draft one", false);
    const kept = await post(kind, other, "Other post", true);
    const before = await readContentVersion(db());

    const res = await remove(who, kind, doomed.id);
    expect(res.status).toBe(204);
    expect(await readContentVersion(db())).toBe(before + 1);
    expect((await db().select().from(posts)).map((row) => row.id).sort()).toEqual(
      [live.id, draft.id, kept.id].sort(),
    );
    const read = async (id: string) =>
      (await (await call("GET", `/posts/${id}`, who)).json()) as {
        tags: Term[];
        category: Term | null;
      };
    for (const id of [live.id, draft.id]) {
      const row = await read(id);
      expect(row.tags).toEqual(kind === "tag" ? [] : row.tags);
      expect(row.category).toBeNull();
    }
    const stayed = await read(kept.id);
    expect(kind === "tag" ? stayed.tags.map((t) => t.name) : stayed.category?.name).toEqual(
      kind === "tag" ? ["Other"] : "Other",
    );
    const list = (await (await call("GET", base(kind), who)).json()) as { data: Term[] };
    expect(list.data.map((item) => item.name)).toEqual(["Other"]);
    if (kind === "tag")
      expect(await db().select().from(postTags).where(eq(postTags.tagId, doomed.id))).toHaveLength(
        0,
      );
    else
      expect(await db().select().from(posts).where(eq(posts.categoryId, doomed.id))).toHaveLength(
        0,
      );
  });

  it("does not raise the content version when no live post had it", async () => {
    const who = { cookie: await signIn("owner@example.com", "owner") };
    const term = await make(kind, "Quiet");
    await post(kind, term, "Only a draft", false);
    const before = await readContentVersion(db());
    expect((await remove(who, kind, term.id)).status).toBe(204);
    expect(await readContentVersion(db())).toBe(before);
  });

  it("takes its old-address redirects with it, writes the log, and says not found twice", async () => {
    const who = { cookie: await signIn("owner@example.com", "owner") };
    const term = await make(kind, "First name");
    await patch(who, kind, term.id, { name: "Second name" });
    expect(await redirects()).toHaveLength(1);
    expect((await remove(who, kind, term.id)).status).toBe(204);
    expect(await redirects()).toHaveLength(0);
    expect(await findRenamedSlug(db(), kind, "first-name")).toBeNull();
    const entries = await db()
      .select()
      .from(activityEntries)
      .where(eq(activityEntries.action, `${kind}.deleted`));
    expect(entries).toHaveLength(1);
    expect(JSON.parse(entries[0]?.details ?? "{}")).toEqual({ livePosts: 0 });
    expect((await remove(who, kind, term.id)).status).toBe(404);
  });

  it("can be made again after a delete, as a new one", async () => {
    const who = { cookie: await signIn("owner@example.com", "owner") };
    const term = await make(kind, "Again");
    await remove(who, kind, term.id);
    const again = await make(kind, "Again");
    expect(again.id).not.toBe(term.id);
  });
});

describe.each(KINDS)("who may rename or delete a %s", (kind) => {
  it("is the Owner and the Editor only", async () => {
    const ownerWho = { cookie: await signIn("owner@example.com", "owner") };
    const editor = { cookie: await signIn("editor@example.com", "editor") };
    const author = { cookie: await signIn("author@example.com", "author") };
    const reader = { cookie: await signIn("reader@example.com", "reader") };
    const key = await createAgentKey(db(), owner, {
      name: "Everything",
      scopes: ["posts:read", "drafts:write", "media:write"],
    });
    const term = await make(kind, "Guarded");
    const callers: [string, Who, number][] = [
      ["author", author, 403],
      ["reader", reader, 403],
      ["key", { bearer: key.secret }, 403],
      ["stranger", {}, 401],
    ];
    for (const [label, who, status] of callers) {
      expect((await patch(who, kind, term.id, { name: "Changed" })).status, `rename ${label}`).toBe(
        status,
      );
      expect((await remove(who, kind, term.id)).status, `delete ${label}`).toBe(status);
    }
    const list = (await (await call("GET", base(kind), ownerWho)).json()) as { data: Term[] };
    expect(list.data.map((item) => item.name)).toEqual(["Guarded"]);
    expect((await patch(editor, kind, term.id, { name: "By editor" })).status).toBe(200);
    expect((await remove(ownerWho, kind, term.id)).status).toBe(204);
  });

  it("is checked in packages/core as well, whatever the route does", async () => {
    const term = await make(kind, "Core guard");
    const others: [string, Actor][] = [
      ["author", { type: "user", id: "usr_00000000000000000000000f", role: "author" }],
      ["reader", { type: "user", id: "usr_00000000000000000000000g", role: "reader" }],
      [
        "key",
        {
          type: "agent_key",
          id: "key_00000000000000000000000a",
          scopes: ["posts:read", "drafts:write"],
        },
      ],
      ["system", { type: "system" }],
    ];
    const rename = kind === "tag" ? renameTag : renameCategory;
    const del = kind === "tag" ? deleteTag : deleteCategory;
    for (const [label, actor] of others) {
      await expect(rename(db(), actor, term.id, "Nope"), label).rejects.toMatchObject({
        code: "not_allowed",
      });
      await expect(del(db(), actor, term.id), label).rejects.toMatchObject({ code: "not_allowed" });
    }
    const table = kind === "tag" ? tags : categories;
    expect((await db().select().from(table).where(eq(table.id, term.id)))[0]?.name).toBe(
      "Core guard",
    );
  });
});

describe("tags in the search index", () => {
  it("follows a rename and a delete of a tag", async () => {
    const who = { cookie: await signIn("owner@example.com", "owner") };
    const term = await make("tag", "Zebrafish");
    await post("tag", term, "A plain title", true);
    expect((await searchPublishedPosts(db(), "zebrafish")).map((hit) => hit.title)).toEqual([
      "A plain title",
    ]);
    await patch(who, "tag", term.id, { name: "Quokka" });
    expect(await searchPublishedPosts(db(), "zebrafish")).toEqual([]);
    expect((await searchPublishedPosts(db(), "quokka")).map((hit) => hit.title)).toEqual([
      "A plain title",
    ]);
    await remove(who, "tag", term.id);
    expect(await searchPublishedPosts(db(), "quokka")).toEqual([]);
    expect((await searchPublishedPosts(db(), "plain")).map((hit) => hit.title)).toEqual([
      "A plain title",
    ]);
  });
});

describe("the labels a reader may find", () => {
  it("lists a tag or a category only when a live post has it", async () => {
    const live = await make("tag", "Live tag");
    const draft = await make("tag", "Draft tag");
    const liveCat = await make("category", "Live category");
    const draftCat = await make("category", "Draft category");
    await make("tag", "Nobody tag");
    await post("tag", live, "A", true);
    await post("tag", draft, "B", false);
    await post("category", liveCat, "C", true);
    await post("category", draftCat, "D", false);
    expect(await listPublicTerms(db())).toEqual({
      tags: [{ name: "Live tag", slug: "live-tag" }],
      categories: [{ name: "Live category", slug: "live-category" }],
    });
  });

  it("drops a label when its only live post is taken down or deleted", async () => {
    const term = await make("tag", "Fleeting");
    const gone = await post("tag", term, "Gone", true);
    await db().update(posts).set({ deletedAt: new Date() }).where(eq(posts.id, gone.id));
    expect((await listPublicTerms(db())).tags).toEqual([]);
  });

  it("puts them in the sitemap and in llms.txt, with names made safe", () => {
    const terms = {
      tags: [{ name: "R&D [x]", slug: "r-d-x" }],
      categories: [{ name: "Money <b>", slug: "money" }],
    };
    const xml = sitemapXml("https://press.example.com", [], terms);
    expect(xml).toContain("<loc>https://press.example.com/tag/r-d-x</loc>");
    expect(xml).toContain("<loc>https://press.example.com/category/money</loc>");
    const text = llmsText(
      { siteName: "Site" },
      { tagline: "" },
      [],
      "https://press.example.com",
      terms,
    );
    expect(text).toContain("## Categories");
    expect(text).toContain("## Tags");
    expect(text).toContain("](https://press.example.com/category/money)");
    expect(text).toContain("](https://press.example.com/tag/r-d-x)");
    expect(text).not.toContain("<b>");
    expect(text).toContain("R&D \\[x\\]");
  });

  it("leaves both files as they were when there are no labels", () => {
    const xml = sitemapXml("https://press.example.com", []);
    expect(xml).not.toContain("/tag/");
    expect(xml).not.toContain("/category/");
    const text = llmsText({ siteName: "Site" }, { tagline: "" }, [], "https://press.example.com");
    expect(text).not.toContain("## Tags");
    expect(text).not.toContain("## Categories");
  });
});
