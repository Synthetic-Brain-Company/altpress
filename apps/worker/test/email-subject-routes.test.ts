import { env } from "cloudflare:test";
import { createAuth } from "@altpress/auth";
import type { ExportPost } from "@altpress/core";
import { activityEntries, createDb, posts, user } from "@altpress/db";
import { createTestOutbox } from "@altpress/email";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { outboxFor } from "../src/email";
import { postJson, postMarkdown } from "../src/export-zip";
import { resetDatabase } from "./migrate";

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

beforeEach(async () => {
  await resetDatabase();
  outboxFor(testEnv).clear();
});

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

function call(method: string, path: string, cookie: string, body?: unknown) {
  return createApp().request(
    `${BASE_URL}/api/v1${path}`,
    {
      method,
      headers: { cookie, ...(body === undefined ? {} : { "content-type": "application/json" }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    },
    testEnv,
  );
}

interface Detail {
  id: string;
  emailSubject: string;
  emailPreview: string;
}

async function newPost(cookie: string) {
  const res = await call("POST", "/posts", cookie, { title: "The UPI fee" });
  expect(res.status).toBe(201);
  return (await res.json()) as Detail;
}

describe("the email subject line and preview text of a post", () => {
  it("start empty, are saved trimmed, shown on read and list, and cleared with an empty text", async () => {
    const cookie = await signIn("owner@example.test", "owner");
    const post = await newPost(cookie);
    expect([post.emailSubject, post.emailPreview]).toEqual(["", ""]);
    const set = await call("PATCH", `/posts/${post.id}`, cookie, {
      emailSubject: "  Who pays the UPI fee?  ",
      emailPreview: "  The fee is back.  ",
    });
    expect(set.status).toBe(200);
    expect(await set.json()).toMatchObject({
      emailSubject: "Who pays the UPI fee?",
      emailPreview: "The fee is back.",
    });
    const read = (await (await call("GET", `/posts/${post.id}`, cookie)).json()) as Detail;
    expect(read.emailSubject).toBe("Who pays the UPI fee?");
    const list = (await (await call("GET", "/posts", cookie)).json()) as { data: Detail[] };
    expect(list.data[0]?.emailPreview).toBe("The fee is back.");
    const cleared = await call("PATCH", `/posts/${post.id}`, cookie, { emailSubject: "" });
    expect(await cleared.json()).toMatchObject({
      emailSubject: "",
      emailPreview: "The fee is back.",
    });
  });

  it("refuse text that is too long, not text, or has control characters", async () => {
    const cookie = await signIn("owner@example.test", "owner");
    const post = await newPost(cookie);
    const ok = async (body: object) =>
      (await call("PATCH", `/posts/${post.id}`, cookie, body)).status;
    expect(await ok({ emailSubject: "x".repeat(150) })).toBe(200);
    expect(await ok({ emailPreview: "y".repeat(200) })).toBe(200);
    for (const bad of [
      { emailSubject: "x".repeat(151) },
      { emailPreview: "y".repeat(201) },
      { emailSubject: "bad\u0007" },
      { emailPreview: "bad\u0007" },
      { emailSubject: 5 },
    ]) {
      expect(await ok(bad), JSON.stringify(bad)).toBe(400);
    }
  });

  it("write the change to the activity log by field name, without the text", async () => {
    const cookie = await signIn("owner@example.test", "owner");
    const post = await newPost(cookie);
    await call("PATCH", `/posts/${post.id}`, cookie, { emailSubject: "A secret-ish subject" });
    const rows = await db().select().from(activityEntries);
    const entry = rows.find((row) => row.action === "post.updated");
    expect(JSON.stringify(entry)).toContain("emailSubject");
    expect(JSON.stringify(entry)).not.toContain("A secret-ish subject");
  });
});

describe("the test email", () => {
  async function addPost(extra: Partial<typeof posts.$inferInsert> = {}) {
    const id = "pst_000000000000000000000001";
    await db()
      .insert(posts)
      .values({
        id,
        title: "The UPI fee",
        slug: "the-upi-fee",
        content: JSON.stringify({
          type: "doc",
          content: [{ type: "paragraph", content: [{ type: "text", text: "The words of it." }] }],
        }),
        status: "published",
        createdByType: "user",
        createdById: "usr_00000000000000000000000a",
        publishedAt: new Date(),
        ...extra,
      });
    return id;
  }

  it("uses the chosen subject line and preview text", async () => {
    const postId = await addPost({
      emailSubject: "Who pays the UPI fee?",
      emailPreview: "A short line for the inbox.",
    });
    const cookie = await signIn("owner@example.test", "owner");
    expect((await call("POST", "/issues/test", cookie, { postId })).status).toBe(200);
    const mail = outboxFor(testEnv).messages[0];
    expect(mail?.subject).toBe("[Test] Who pays the UPI fee?");
    expect(mail?.html).toContain("A short line for the inbox.");
  });

  it("falls back to the post title and the start of the text when they are empty", async () => {
    const postId = await addPost();
    const cookie = await signIn("owner@example.test", "owner");
    await call("POST", "/issues/test", cookie, { postId });
    const mail = outboxFor(testEnv).messages[0];
    expect(mail?.subject).toBe("[Test] The UPI fee");
    expect(mail?.html).toContain("The words of it.");
  });
});

describe("the export", () => {
  const post: ExportPost = {
    id: "pst_a",
    kind: "post",
    title: "T",
    subtitle: "",
    slug: "t",
    status: "published",
    delivery: "none",
    content: JSON.stringify({ type: "doc", content: [] }),
    seoTitle: "",
    seoDescription: "",
    emailSubject: "Who pays the UPI fee?",
    emailPreview: "A short line for the inbox.",
    coverMediaId: "",
    scheduledAt: null,
    publishedAt: null,
    deletedAt: null,
    createdAt: new Date("2026-12-01T10:00:00Z"),
    updatedAt: new Date("2026-12-01T10:00:00Z"),
    tags: [],
    category: null,
    author: null,
  };

  it("keeps the subject line and preview text in the Markdown and the JSON", () => {
    const md = postMarkdown(post, new Map());
    expect(md).toContain('email_subject: "Who pays the UPI fee?"');
    expect(md).toContain('email_preview: "A short line for the inbox."');
    const json = JSON.parse(postJson(post)) as Record<string, unknown>;
    expect(json.emailSubject).toBe("Who pays the UPI fee?");
    expect(json.emailPreview).toBe("A short line for the inbox.");
  });

  it("leaves the lines out of the Markdown header when they are empty", () => {
    const md = postMarkdown({ ...post, emailSubject: "", emailPreview: "" }, new Map());
    expect(md).not.toContain("email_subject");
    expect(md).not.toContain("email_preview");
  });
});
