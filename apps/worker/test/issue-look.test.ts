import { env } from "cloudflare:test";
import { createAuth } from "@altpress/auth";
import { createDb, posts, user } from "@altpress/db";
import { createTestOutbox } from "@altpress/email";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { outboxFor } from "../src/email";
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

function preview(headers: Record<string, string>, body: unknown) {
  return app.request(
    `${BASE_URL}/api/v1/issues/preview`,
    {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify(body),
    },
    testEnv,
  );
}

let counter = 0;
async function addPost(extra: Partial<typeof posts.$inferInsert> = {}) {
  counter += 1;
  const id = `pst_${String(counter).padStart(24, "0")}`;
  await db()
    .insert(posts)
    .values({
      id,
      title: `Post ${counter}`,
      slug: `post-${counter}`,
      content: JSON.stringify({
        type: "doc",
        content: [{ type: "paragraph", content: [{ type: "text", text: "The words of it." }] }],
      }),
      status: "draft",
      createdByType: "user",
      createdById: OWNER_ID,
      ...extra,
    });
  return id;
}

beforeEach(async () => {
  await resetDatabase();
  counter = 0;
  outboxFor(testEnv).clear();
});

describe("the email preview uses the AltPress newsletter frame", () => {
  it("has the title link, the post, the read-on-the-web button and the reader footer", async () => {
    const postId = await addPost();
    const cookie = await signIn("owner@example.test", "owner");
    const res = await preview({ cookie }, { postId });
    const { html } = (await res.json()) as { html: string };
    expect(html.startsWith("<!DOCTYPE html>")).toBe(true);
    expect(html).toContain('class="post"');
    expect(html).toContain("The words of it.");
    expect(html).toContain("Read it on the web");
    expect(html).toContain(`href="${BASE_URL}/post-1"`);
    expect(html).toContain("Email choices");
    // The preview has no reader, so the unsubscribe placeholder is swapped for the site home.
    expect(html).not.toContain("RESEND_UNSUBSCRIBE_URL");
    expect(html).toContain(`href="${BASE_URL}/"`);
  });

  it("never lets a writer's braces reach Resend", async () => {
    const postId = await addPost({
      title: "Hi {{{contact.first_name}}}",
      content: JSON.stringify({
        type: "doc",
        content: [
          { type: "paragraph", content: [{ type: "text", text: "Dear {{{contact.track}}}" }] },
        ],
      }),
    });
    const cookie = await signIn("owner@example.test", "owner");
    const res = await preview({ cookie }, { postId });
    const { html } = (await res.json()) as { html: string };
    const outsideStyle = html.replace(/<style[\s\S]*?<\/style>/g, "");
    expect(outsideStyle).not.toContain("{{{");
  });
});
