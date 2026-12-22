import { env } from "cloudflare:test";
import { createAuth } from "@altpress/auth";
import { createDb, issues, posts, user } from "@altpress/db";
import { createTestOutbox } from "@altpress/email";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { resetDatabase } from "./migrate";

const BASE_URL = "http://localhost:8787";
const AUTH_SECRET = "made-up-test-secret-that-is-long-enough-123456";
const MASTER_KEY = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
const OWNER_ID = "usr_00000000000000000000000a";
const testEnv = {
  ...env,
  ENV: "test",
  SITE_URL: BASE_URL,
  BETTER_AUTH_SECRET: AUTH_SECRET,
  MASTER_KEY,
} as unknown as Env;
const db = () => createDb(env.DB);
const app = createApp();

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
async function addIssue() {
  counter += 1;
  const postId = `pst_${String(counter).padStart(24, "0")}`;
  await db()
    .insert(posts)
    .values({
      id: postId,
      title: `Post ${counter}`,
      slug: `post-${counter}`,
      content: JSON.stringify({ type: "doc", content: [] }),
      status: "published",
      createdByType: "user",
      createdById: OWNER_ID,
      publishedAt: new Date(),
    });
  await db().insert(issues).values({ postId, requestedByType: "user", requestedById: OWNER_ID });
  return postId;
}

beforeEach(async () => {
  await resetDatabase();
  counter = 0;
});

describe("GET /api/v1/issues?postId=", () => {
  it("shows only the issue of that post", async () => {
    const first = await addIssue();
    const second = await addIssue();
    await signIn("owner@example.test", "owner");
    const cookie = await signIn("editor@example.test", "editor");
    const get = async (query: string) => {
      const res = await app.request(
        `${BASE_URL}/api/v1/issues${query}`,
        { headers: { cookie } },
        testEnv,
      );
      expect(res.status).toBe(200);
      return (await res.json()) as { data: { postId: string }[]; nextCursor: string | null };
    };
    expect((await get("")).data).toHaveLength(2);
    expect((await get(`?postId=${first}`)).data.map((row) => row.postId)).toEqual([first]);
    expect((await get(`?postId=${second}`)).data.map((row) => row.postId)).toEqual([second]);
    expect((await get("?postId=pst_nothere")).data).toEqual([]);
  });

  it("refuses an empty post ID", async () => {
    await signIn("owner@example.test", "owner");
    const cookie = await signIn("editor@example.test", "editor");
    const res = await app.request(
      `${BASE_URL}/api/v1/issues?postId=`,
      { headers: { cookie } },
      testEnv,
    );
    expect(res.status).toBe(400);
  });
});
