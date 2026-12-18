import { env } from "cloudflare:test";
import { createAuth } from "@altpress/auth";
import {
  type Actor,
  createAgentKey,
  createDraft,
  getPublishedPost,
  publishPost,
  readContentVersion,
} from "@altpress/core";
import { activityEntries, createDb, eq, media, user } from "@altpress/db";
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

async function signIn(
  email: string,
  role: "owner" | "editor" | "author" | "reader",
  name = "Example Person",
) {
  const [person] = await db()
    .insert(user)
    .values({ name, email, emailVerified: true, role })
    .returning();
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
  return { cookie, id: person?.id ?? "" };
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

interface Detail {
  id: string;
  cover: { id: string; url: string; width: number; height: number } | null;
  author: { id: string; name: string } | null;
}

async function newPost(who: Who, title = "A post") {
  const res = await call("POST", "/posts", who, { title });
  expect(res.status).toBe(201);
  return (await res.json()) as Detail;
}

async function picture(id = "med_aaaaaaaaaaaaaaaaaaaaaaaa", width = 800, height = 400) {
  await db().insert(media).values({
    id,
    filename: "cover.png",
    contentType: "image/png",
    byteSize: 100,
    width,
    height,
    createdByType: "user",
    createdById: "usr_00000000000000000000000a",
  });
  return id;
}

describe("the cover picture", () => {
  it("is set, shown with its size and address, and taken off", async () => {
    const who = await signIn("owner@example.com", "owner");
    const post = await newPost(who);
    expect(post.cover).toBeNull();
    const id = await picture();
    const set = await call("PATCH", `/posts/${post.id}`, who, { coverMediaId: id });
    expect(set.status).toBe(200);
    expect(((await set.json()) as Detail).cover).toEqual({
      id,
      url: `/media/${id}`,
      width: 800,
      height: 400,
    });
    expect(((await (await call("GET", `/posts/${post.id}`, who)).json()) as Detail).cover?.id).toBe(
      id,
    );
    const list = (await (await call("GET", "/posts", who)).json()) as { data: Detail[] };
    expect(list.data[0]?.cover?.id).toBe(id);
    const gone = await call("PATCH", `/posts/${post.id}`, who, { coverMediaId: null });
    expect(((await gone.json()) as Detail).cover).toBeNull();
  });

  it("refuses an ID that is not an uploaded picture, and changes nothing", async () => {
    const who = await signIn("owner@example.com", "owner");
    const post = await newPost(who);
    const id = await picture();
    await call("PATCH", `/posts/${post.id}`, who, { coverMediaId: id });
    for (const bad of [
      "x",
      "med_short",
      "https://example.com/a.png",
      `/media/${id}`,
      "med_bbbbbbbbbbbbbbbbbbbbbbbb",
      5,
    ]) {
      const res = await call("PATCH", `/posts/${post.id}`, who, { coverMediaId: bad });
      expect(res.status, String(bad)).toBe(400);
      if (typeof bad === "string") {
        expect(await res.json()).toMatchObject({ error: { field: "coverMediaId" } });
      }
    }
    expect(((await (await call("GET", `/posts/${post.id}`, who)).json()) as Detail).cover?.id).toBe(
      id,
    );
  });

  it("can be set by a key that made the draft, and is logged as a cover change", async () => {
    await signIn("owner@example.com", "owner");
    const key = await createAgentKey(db(), owner, { name: "W", scopes: ["drafts:write"] });
    const who = { bearer: key.secret };
    const post = await newPost(who);
    const id = await picture();
    expect((await call("PATCH", `/posts/${post.id}`, who, { coverMediaId: id })).status).toBe(200);
    const entries = (await db().select().from(activityEntries)).filter(
      (entry) => entry.action === "post.updated",
    );
    expect(entries.at(-1)?.details).toContain('"cover"');
  });

  it("raises the content version when a live post changes its cover, and not for a draft", async () => {
    const who = await signIn("owner@example.com", "owner");
    const post = await newPost(who);
    const id = await picture();
    const before = await readContentVersion(db());
    await call("PATCH", `/posts/${post.id}`, who, { coverMediaId: id });
    expect(await readContentVersion(db())).toBe(before);
    await publishPost(db(), owner, post.id);
    const live = await readContentVersion(db());
    await call("PATCH", `/posts/${post.id}`, who, { coverMediaId: null });
    expect(await readContentVersion(db())).toBe(live + 1);
  });
});

describe("the author", () => {
  it("is chosen by the owner from the team, and shown by name only", async () => {
    const who = await signIn("owner@example.com", "owner", "Olive Owner");
    const writer = await signIn("writer@example.com", "author", "Wren Writer");
    const post = await newPost(who);
    expect(post.author).toBeNull();
    const set = await call("PATCH", `/posts/${post.id}`, who, { authorId: writer.id });
    expect(set.status).toBe(200);
    const body = (await set.json()) as Detail;
    expect(body.author).toEqual({ id: writer.id, name: "Wren Writer" });
    expect(JSON.stringify(body)).not.toContain("writer@example.com");
    const cleared = await call("PATCH", `/posts/${post.id}`, who, { authorId: null });
    expect(((await cleared.json()) as Detail).author).toBeNull();
  });

  it("must be a person on the team", async () => {
    const who = await signIn("owner@example.com", "owner");
    const reader = await signIn("reader@example.com", "reader");
    const post = await newPost(who);
    for (const bad of [reader.id, "usr_doesnotexist0000000000000", "", 7]) {
      const res = await call("PATCH", `/posts/${post.id}`, who, { authorId: bad });
      expect(res.status, String(bad)).toBe(400);
    }
    expect(
      ((await (await call("GET", `/posts/${post.id}`, who)).json()) as Detail).author,
    ).toBeNull();
  });

  it("lets an Author name only themselves", async () => {
    const ownerWho = await signIn("owner@example.com", "owner");
    const author = await signIn("author@example.com", "author", "Ann Author");
    const mine = await newPost(author);
    const self = await call("PATCH", `/posts/${mine.id}`, author, { authorId: author.id });
    expect(self.status).toBe(200);
    const other = await call("PATCH", `/posts/${mine.id}`, author, { authorId: ownerWho.id });
    expect(other.status).toBe(403);
    expect(
      ((await (await call("GET", `/posts/${mine.id}`, author)).json()) as Detail).author?.id,
    ).toBe(author.id);
  });

  it("can never be set by an agent key", async () => {
    const ownerWho = await signIn("owner@example.com", "owner");
    const key = await createAgentKey(db(), owner, { name: "W", scopes: ["drafts:write"] });
    const who = { bearer: key.secret };
    const post = await newPost(who);
    for (const authorId of [ownerWho.id, null]) {
      expect((await call("PATCH", `/posts/${post.id}`, who, { authorId })).status).toBe(403);
    }
  });

  it("is listed by name for staff only, with no email", async () => {
    const ownerWho = await signIn("owner@example.com", "owner", "Zed Owner");
    await signIn("editor@example.com", "editor", "Abe Editor");
    const reader = await signIn("reader@example.com", "reader", "Rae Reader");
    const res = await call("GET", "/authors", ownerWho);
    expect(res.status).toBe(200);
    const text = JSON.stringify(await res.clone().json());
    expect(text).not.toContain("@example.com");
    expect(text).not.toContain("Rae Reader");
    expect(((await res.json()) as { data: { name: string }[] }).data.map((p) => p.name)).toEqual([
      "Abe Editor",
      "Zed Owner",
    ]);
    expect((await call("GET", "/authors", reader)).status).toBe(403);
    expect((await call("GET", "/authors", {})).status).toBe(401);
    const key = await createAgentKey(db(), owner, { name: "R", scopes: ["posts:read"] });
    expect((await call("GET", "/authors", { bearer: key.secret })).status).toBe(403);
  });
});

describe("what a reader sees", () => {
  it("gets the cover and the author's name, and nothing else about them", async () => {
    const who = await signIn("owner@example.com", "owner", "Olive Owner");
    const post = await newPost(who, "Shown");
    const id = await picture();
    await call("PATCH", `/posts/${post.id}`, who, { coverMediaId: id, authorId: who.id });
    await publishPost(db(), owner, post.id);
    const page = await getPublishedPost(db(), "shown");
    expect(page?.cover).toEqual({ url: `/media/${id}`, width: 800, height: 400 });
    expect(page?.author).toEqual({ name: "Olive Owner" });
  });

  it("shows no author and no cover when none was chosen or the row is gone", async () => {
    const who = await signIn("owner@example.com", "owner");
    const { post } = await createDraft(db(), owner, { title: "Plain" });
    await publishPost(db(), owner, post.id);
    const plain = await getPublishedPost(db(), "plain");
    expect(plain?.cover).toBeNull();
    expect(plain?.author).toBeNull();

    const id = await picture();
    await call("PATCH", `/posts/${post.id}`, who, { coverMediaId: id, authorId: who.id });
    await db().delete(media).where(eq(media.id, id));
    await db().delete(user).where(eq(user.id, who.id));
    const after = await getPublishedPost(db(), "plain");
    expect(after?.cover).toBeNull();
    expect(after?.author).toBeNull();
  });
});
