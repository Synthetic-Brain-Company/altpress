import { env } from "cloudflare:test";
import { createAuth } from "@altpress/auth";
import { createAgentKey } from "@altpress/core";
import { createDb, emailLinks, issues, posts, user } from "@altpress/db";
import { createTestOutbox } from "@altpress/email";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { resetDatabase } from "./migrate";

const BASE_URL = "http://localhost:8787";
const AUTH_SECRET = "made-up-test-secret-that-is-long-enough-123456";
const MASTER_KEY = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
const OWNER_ID = "usr_00000000000000000000000a";
const owner = { type: "user", id: OWNER_ID, role: "owner" } as const;
const testEnv = {
  ...env,
  ENV: "test",
  SITE_URL: BASE_URL,
  BETTER_AUTH_SECRET: AUTH_SECRET,
  MASTER_KEY,
} as unknown as Env;
const db = () => createDb(env.DB);
const app = createApp();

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

const get = (path: string, headers: Record<string, string>) =>
  app.request(`${BASE_URL}/api/v1/issues${path}`, { headers }, testEnv);

/** A sent issue with two links. The first has 3 clicks and 1 scanner click, the second none. */
async function addSentIssue() {
  const postId = "pst_000000000000000000000001";
  await db()
    .insert(posts)
    .values({
      id: postId,
      title: "Who pays for the press?",
      slug: "who-pays",
      content: JSON.stringify({ type: "doc", content: [] }),
      status: "published",
      createdByType: "user",
      createdById: OWNER_ID,
      publishedAt: new Date(),
    });
  const [row] = await db()
    .insert(issues)
    .values({
      postId,
      requestedByType: "user",
      requestedById: OWNER_ID,
      status: "sent",
      sentAt: new Date(),
      recipientCount: 40,
    })
    .returning({ id: issues.id });
  const id = row?.id ?? "";
  await db()
    .insert(emailLinks)
    .values([
      { issueId: id, position: 2, url: "https://example.test/second", clicks: 0 },
      {
        issueId: id,
        position: 1,
        url: "https://example.test/first",
        clicks: 3,
        filteredClicks: 1,
      },
    ]);
  return id;
}

beforeEach(async () => {
  await resetDatabase();
});

describe("the clicks of an issue in GET /api/v1/issues", () => {
  it("sends `clicks` for each issue, as docs/API.md says", async () => {
    await addSentIssue();
    const cookie = await signIn("owner@example.test", "owner");
    const res = await get("", { cookie });
    const body = (await res.json()) as {
      data: { clicks?: { counted: number; filtered: number } }[];
    };
    expect(body.data[0]?.clicks).toEqual({ counted: 3, filtered: 1 });
  });
});

describe("GET /api/v1/issues/{id}", () => {
  it("answers with the issue, its numbers and its links in the order they appear", async () => {
    const id = await addSentIssue();
    const cookie = await signIn("owner@example.test", "owner");
    const res = await get(`/${id}`, { cookie });
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const { data } = (await res.json()) as { data: Record<string, unknown> };
    expect(data).toMatchObject({
      id,
      postTitle: "Who pays for the press?",
      status: "sent",
      recipientCount: 40,
      delivery: { delivered: 0, bounced: 0, complained: 0 },
      clicks: { counted: 3, filtered: 1 },
    });
    expect(data.links).toEqual([
      { position: 1, url: "https://example.test/first", clicks: 3, filteredClicks: 1 },
      { position: 2, url: "https://example.test/second", clicks: 0, filteredClicks: 0 },
    ]);
  });

  it("has an empty list of links for an issue that was never sent", async () => {
    const postId = "pst_000000000000000000000002";
    await db()
      .insert(posts)
      .values({
        id: postId,
        title: "Waiting",
        slug: "waiting",
        content: JSON.stringify({ type: "doc", content: [] }),
        status: "published",
        createdByType: "user",
        createdById: OWNER_ID,
        publishedAt: new Date(),
      });
    const [row] = await db()
      .insert(issues)
      .values({ postId, requestedByType: "user", requestedById: OWNER_ID })
      .returning({ id: issues.id });
    const cookie = await signIn("owner@example.test", "owner");
    const res = await get(`/${row?.id}`, { cookie });
    expect(res.status).toBe(200);
    expect(((await res.json()) as { data: { links: unknown[] } }).data.links).toEqual([]);
  });

  it("says 404 for an ID that no issue has", async () => {
    const cookie = await signIn("owner@example.test", "owner");
    const res = await get("/iss_doesnotexist0000000000", { cookie });
    expect(res.status).toBe(404);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe("not_found");
  });

  it("follows the rules of the list: editor yes, author no, nobody signed in 401", async () => {
    const id = await addSentIssue();
    const editor = await signIn("editor@example.test", "editor");
    expect((await get(`/${id}`, { cookie: editor })).status).toBe(200);
    const author = await signIn("author@example.test", "author");
    expect((await get(`/${id}`, { cookie: author })).status).toBe(403);
    expect((await get(`/${id}`, {})).status).toBe(401);
  });

  it("works for a key with posts:read, like the list, and not for a key without it", async () => {
    const id = await addSentIssue();
    const reading = await createAgentKey(db(), owner, { name: "Reader", scopes: ["posts:read"] });
    const other = await createAgentKey(db(), owner, {
      name: "Other",
      scopes: ["subscribers:count"],
    });
    expect((await get(`/${id}`, { authorization: `Bearer ${reading.secret}` })).status).toBe(200);
    expect((await get(`/${id}`, { authorization: `Bearer ${other.secret}` })).status).toBe(403);
  });
});
