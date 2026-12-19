import { env } from "cloudflare:test";
import { createAuth } from "@altpress/auth";
import { type Actor, createAgentKey, deletePost } from "@altpress/core";
import { createDb, user } from "@altpress/db";
import { createTestOutbox } from "@altpress/email";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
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

interface Category {
  id: string;
  name: string;
  slug: string;
}

interface PostBody {
  id: string;
  title: string;
  category: Category | null;
}

async function makeCategory(who: Who, name: string) {
  const res = await call("POST", "/categories", who, { name });
  expect(res.status).toBe(201);
  return (await res.json()) as Category;
}

async function newPost(who: Who, title: string, extra: Record<string, unknown> = {}) {
  const res = await call("POST", "/posts", who, { title, ...extra });
  expect(res.status).toBe(201);
  return (await res.json()) as PostBody;
}

async function titles(who: Who, query: string) {
  const res = await call("GET", `/posts${query}`, who);
  expect(res.status).toBe(200);
  const body = (await res.json()) as { data: PostBody[]; counts: { all: number } };
  return { names: body.data.map((post) => post.title).sort(), counts: body.counts };
}

describe("listing posts by category", () => {
  it("lists only the posts in that category, and the counts do not change", async () => {
    const who = { cookie: await signIn("owner@example.com", "owner") };
    const money = await makeCategory(who, "Home Loans");
    const other = await makeCategory(who, "Travel");
    await newPost(who, "A", { categoryId: money.id });
    await newPost(who, "B", { categoryId: money.id });
    await newPost(who, "C", { categoryId: other.id });
    await newPost(who, "D");
    const found = await titles(who, "?category=home-loans");
    expect(found.names).toEqual(["A", "B"]);
    expect(found.counts.all).toBe(4);
    // The name works too: it gives the same address.
    expect((await titles(who, "?category=Home%20Loans")).names).toEqual(["A", "B"]);
    expect((await titles(who, "?category=nothing-here")).names).toEqual([]);
    expect((await titles(who, "")).names).toEqual(["A", "B", "C", "D"]);
  });

  it("refuses a value that is not a category name", async () => {
    const who = { cookie: await signIn("owner@example.com", "owner") };
    for (const value of [`${"x".repeat(300)}`, "x".repeat(41), "%20", "!!!"]) {
      const res = await call("GET", `/posts?category=${value}`, who);
      expect(res.status).toBe(400);
      const body = (await res.json()) as { error: { code: string; field: string } };
      expect(body.error).toMatchObject({ code: "invalid_input", field: "category" });
    }
  });

  it("works with the status, the tag and the paging", async () => {
    const who = { cookie: await signIn("owner@example.com", "owner") };
    const money = await makeCategory(who, "Money");
    for (const n of [1, 2, 3])
      await newPost(who, `Rent ${n}`, { categoryId: money.id, tags: ["Rent"] });
    await newPost(who, "Plain", { categoryId: money.id });
    await newPost(who, "Elsewhere", { tags: ["Rent"] });
    expect((await titles(who, "?category=money&tag=rent")).names).toEqual([
      "Rent 1",
      "Rent 2",
      "Rent 3",
    ]);
    expect((await titles(who, "?category=money&status=published")).names).toEqual([]);
    const first = (await (await call("GET", "/posts?category=money&limit=2", who)).json()) as {
      data: unknown[];
      nextCursor: string;
    };
    expect(first.data).toHaveLength(2);
    const second = (await (
      await call("GET", `/posts?category=money&limit=2&cursor=${first.nextCursor}`, who)
    ).json()) as { data: unknown[]; nextCursor: string | null };
    expect(second.data).toHaveLength(2);
    expect(second.nextCursor).toBeNull();
  });

  it("does not list deleted posts, and an author sees only their own", async () => {
    const ownerWho = { cookie: await signIn("owner@example.com", "owner") };
    const authorWho = { cookie: await signIn("author@example.com", "author") };
    const money = await makeCategory(ownerWho, "Money");
    const mine = await newPost(authorWho, "Mine");
    await newPost(ownerWho, "Theirs", { categoryId: money.id });
    const gone = await newPost(ownerWho, "Gone", { categoryId: money.id });
    await call("PATCH", `/posts/${mine.id}`, authorWho, { categoryId: money.id });
    await deletePost(db(), owner, gone.id);
    expect((await titles(ownerWho, "?category=money")).names).toEqual(["Mine", "Theirs"]);
    expect((await titles(authorWho, "?category=money")).names).toEqual(["Mine"]);
  });

  it("lets a key that can read posts use the filter", async () => {
    const ownerWho = { cookie: await signIn("owner@example.com", "owner") };
    const money = await makeCategory(ownerWho, "Money");
    await newPost(ownerWho, "In", { categoryId: money.id });
    const key = await createAgentKey(db(), owner, { name: "Reader", scopes: ["posts:read"] });
    expect((await titles({ bearer: key.secret }, "?category=money")).names).toEqual(["In"]);
  });
});

describe("making a draft in a category", () => {
  it("puts the new draft in the category, or in none", async () => {
    const who = { cookie: await signIn("owner@example.com", "owner") };
    const money = await makeCategory(who, "Money");
    const inside = await newPost(who, "Inside", { categoryId: money.id });
    expect(inside.category).toEqual(money);
    expect((await newPost(who, "Null", { categoryId: null })).category).toBeNull();
    expect((await newPost(who, "Left out")).category).toBeNull();
    const again = (await (await call("GET", `/posts/${inside.id}`, who)).json()) as PostBody;
    expect(again.category).toEqual(money);
  });

  it("refuses a bad category and makes no draft", async () => {
    const who = { cookie: await signIn("owner@example.com", "owner") };
    for (const categoryId of ["cat_000000000000000000000000", "money", 5]) {
      const res = await call("POST", "/posts", who, { title: "Nope", categoryId });
      expect(res.status).toBe(400);
      const body = (await res.json()) as { error: { code: string; field: string } };
      expect(body.error.code).toBe("invalid_input");
      expect(body.error.field).toBe("categoryId");
    }
    expect((await titles(who, "")).names).toEqual([]);
  });

  it("gives back the first draft for the same Idempotency-Key", async () => {
    const who = { cookie: await signIn("owner@example.com", "owner") };
    const money = await makeCategory(who, "Money");
    const send = async () => {
      const headers = {
        cookie: who.cookie ?? "",
        "content-type": "application/json",
        "idempotency-key": "k1",
      };
      return createApp().request(
        `${BASE_URL}/api/v1/posts`,
        { method: "POST", headers, body: JSON.stringify({ title: "Once", categoryId: money.id }) },
        testEnv,
      );
    };
    expect((await send()).status).toBe(201);
    const second = await send();
    expect(second.status).toBe(200);
    expect(((await second.json()) as PostBody).category).toEqual(money);
    expect((await titles(who, "")).names).toEqual(["Once"]);
  });

  it("lets a key with drafts:write choose the category of a new draft", async () => {
    const ownerWho = { cookie: await signIn("owner@example.com", "owner") };
    const money = await makeCategory(ownerWho, "Money");
    const key = await createAgentKey(db(), owner, { name: "Writer", scopes: ["drafts:write"] });
    const made = await newPost({ bearer: key.secret }, "From a key", { categoryId: money.id });
    expect(made.category).toEqual(money);
    const refused = await call(
      "POST",
      "/posts",
      { bearer: key.secret },
      { title: "x", categoryId: "no" },
    );
    expect(refused.status).toBe(400);
  });
});
