import { env } from "cloudflare:test";
import { createAuth } from "@altpress/auth";
import { createDraft, publishDue } from "@altpress/core";
import { activityEntries, createDb, eq, posts, user } from "@altpress/db";
import { createTestOutbox } from "@altpress/email";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { waitAndPublish } from "../src/publish-workflow";
import { resetDatabase } from "./migrate";

const BASE_URL = "http://localhost:8787";
const AUTH_SECRET = "made-up-test-secret-that-is-long-enough-123456";
const MASTER_KEY = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
const testEnv = { ...env, SITE_URL: BASE_URL, BETTER_AUTH_SECRET: AUTH_SECRET, MASTER_KEY };
const db = () => createDb(env.DB);
const HOUR = 3_600_000;

/** A stand-in for the execution context. It records the Workflow runs that the routes start. */
function fakeContext() {
  const started: { postId: string; at: string }[] = [];
  const ctx = {
    waitUntil() {},
    passThroughOnException() {},
    exports: {
      PublishWorkflow: {
        async create(options: { params: { postId: string; at: string } }) {
          started.push(options.params);
          return {};
        },
      },
    },
  };
  return { ctx: ctx as unknown as ExecutionContext, started };
}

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

function request(
  context: ExecutionContext,
  path: string,
  cookie: string,
  method = "GET",
  body?: unknown,
) {
  const headers: Record<string, string> = { cookie };
  if (method !== "GET") headers["content-type"] = "application/json";
  return createApp().request(
    `${BASE_URL}/api/v1${path}`,
    { method, headers, body: method === "GET" ? undefined : JSON.stringify(body ?? {}) },
    testEnv,
    context,
  );
}

async function newDraft(context: ExecutionContext, cookie: string) {
  const response = await request(context, "/posts", cookie, "POST", { title: "A draft" });
  return ((await response.json()) as { id: string }).id;
}

beforeEach(resetDatabase);

describe("POST /api/v1/posts/{id}/publish with a time", () => {
  it("schedules the post, starts one Workflow run, and shows the time", async () => {
    const { ctx, started } = fakeContext();
    const cookie = await signIn("owner@example.com", "owner");
    const id = await newDraft(ctx, cookie);
    const at = new Date(Date.now() + 5 * HOUR).toISOString();
    const response = await request(ctx, `/posts/${id}/publish`, cookie, "POST", {
      scheduledAt: at,
    });
    expect(response.status).toBe(200);
    const body = (await response.json()) as { status: string; scheduledAt: string };
    expect(body.status).toBe("scheduled");
    expect(body.scheduledAt).toBe(at);
    expect(started).toEqual([{ postId: id, at }]);
    // The reader site does not show a scheduled post.
    const [row] = await db().select().from(posts).where(eq(posts.id, id));
    expect(row?.publishedAt).toBeNull();
  });

  it("still schedules when the Workflow cannot start, because the cron is the safety net", async () => {
    const cookie = await signIn("owner@example.com", "owner");
    const { ctx } = fakeContext();
    const id = await newDraft(ctx, cookie);
    const broken = {
      waitUntil() {},
      passThroughOnException() {},
      exports: {
        PublishWorkflow: {
          create: async () => {
            throw new Error("down");
          },
        },
      },
    } as unknown as ExecutionContext;
    const response = await request(broken, `/posts/${id}/publish`, cookie, "POST", {
      scheduledAt: new Date(Date.now() + HOUR).toISOString(),
    });
    expect(response.status).toBe(200);
    expect(((await response.json()) as { status: string }).status).toBe("scheduled");
    // And with no execution context at all.
    const id2 = await newDraft(ctx, cookie);
    const bare = await createApp().request(
      `${BASE_URL}/api/v1/posts/${id2}/publish`,
      {
        method: "POST",
        headers: { cookie, "content-type": "application/json" },
        body: JSON.stringify({ scheduledAt: new Date(Date.now() + HOUR).toISOString() }),
      },
      testEnv,
    );
    expect(bare.status).toBe(200);
  });

  it("answers 400 for a bad time and for an unknown field", async () => {
    const { ctx, started } = fakeContext();
    const cookie = await signIn("owner@example.com", "owner");
    const id = await newDraft(ctx, cookie);
    for (const body of [
      { scheduledAt: "soon" },
      { scheduledAt: new Date(Date.now() - HOUR).toISOString() },
      { scheduledAt: new Date(Date.now() + 400 * 24 * HOUR).toISOString() },
      { scheduledAt: 5 },
      { when: "later" },
    ]) {
      const response = await request(ctx, `/posts/${id}/publish`, cookie, "POST", body);
      expect(response.status).toBe(400);
    }
    expect(started).toHaveLength(0);
    const [row] = await db().select().from(posts).where(eq(posts.id, id));
    expect(row?.status).toBe("draft");
  });

  it("answers 403 for an author, 404 for an unknown post, 409 for a live post", async () => {
    const { ctx } = fakeContext();
    const ownerCookie = await signIn("owner@example.com", "owner");
    const authorCookie = await signIn("author@example.com", "author");
    const at = new Date(Date.now() + HOUR).toISOString();
    const mine = await newDraft(ctx, authorCookie);
    expect(
      (await request(ctx, `/posts/${mine}/publish`, authorCookie, "POST", { scheduledAt: at }))
        .status,
    ).toBe(403);
    expect(
      (await request(ctx, "/posts/pst_nope/publish", ownerCookie, "POST", { scheduledAt: at }))
        .status,
    ).toBe(404);
    const live = await newDraft(ctx, ownerCookie);
    await request(ctx, `/posts/${live}/publish`, ownerCookie, "POST");
    expect(
      (await request(ctx, `/posts/${live}/publish`, ownerCookie, "POST", { scheduledAt: at }))
        .status,
    ).toBe(409);
  });

  it("publishing with no body still publishes at once", async () => {
    const { ctx, started } = fakeContext();
    const cookie = await signIn("owner@example.com", "owner");
    const id = await newDraft(ctx, cookie);
    const response = await request(ctx, `/posts/${id}/publish`, cookie, "POST");
    expect(((await response.json()) as { status: string }).status).toBe("published");
    expect(started).toHaveLength(0);
  });
});

describe("POST /api/v1/posts/{id}/unschedule", () => {
  it("puts a scheduled post back to a draft, and 409s when it is not scheduled", async () => {
    const { ctx } = fakeContext();
    const cookie = await signIn("owner@example.com", "owner");
    const id = await newDraft(ctx, cookie);
    expect((await request(ctx, `/posts/${id}/unschedule`, cookie, "POST")).status).toBe(409);
    await request(ctx, `/posts/${id}/publish`, cookie, "POST", {
      scheduledAt: new Date(Date.now() + HOUR).toISOString(),
    });
    const response = await request(ctx, `/posts/${id}/unschedule`, cookie, "POST");
    expect(response.status).toBe(200);
    const body = (await response.json()) as { status: string; scheduledAt: string | null };
    expect(body).toMatchObject({ status: "draft", scheduledAt: null });
    const actions = (await db().select().from(activityEntries)).map((row) => row.action);
    expect(actions).toContain("post.scheduled");
    expect(actions).toContain("post.unscheduled");
  });

  it("refuses an author", async () => {
    const { ctx } = fakeContext();
    const ownerCookie = await signIn("owner@example.com", "owner");
    const authorCookie = await signIn("author@example.com", "author");
    const id = await newDraft(ctx, ownerCookie);
    await request(ctx, `/posts/${id}/publish`, ownerCookie, "POST", {
      scheduledAt: new Date(Date.now() + HOUR).toISOString(),
    });
    expect((await request(ctx, `/posts/${id}/unschedule`, authorCookie, "POST")).status).toBe(403);
  });
});

describe("the Workflow and the cron", () => {
  it("the Workflow class publishes only the post it was given, and only once it is due", async () => {
    const { post: due } = await createDraft(
      db(),
      { type: "user", id: "usr_owner", role: "owner" },
      { title: "Due" },
    );
    const { post: other } = await createDraft(
      db(),
      { type: "user", id: "usr_owner", role: "owner" },
      { title: "Other" },
    );
    const past = new Date(Date.now() - 1000);
    await db()
      .update(posts)
      .set({ status: "scheduled", scheduledAt: past })
      .where(eq(posts.id, due.id));
    await db()
      .update(posts)
      .set({ status: "scheduled", scheduledAt: past })
      .where(eq(posts.id, other.id));
    // Run the two steps the way the Workflow does.
    const slept: string[] = [];
    const steps = {
      async sleepUntil(_name: string, at: Date | number) {
        slept.push(new Date(at).toISOString());
      },
      async do(_name: string, work: () => Promise<unknown>) {
        return await work();
      },
    };
    await waitAndPublish(env, { postId: due.id, at: past.toISOString() }, steps as never);
    expect(slept).toEqual([past.toISOString()]);
    const status = async (id: string) =>
      (await db().select().from(posts).where(eq(posts.id, id)))[0]?.status;
    expect(await status(due.id)).toBe("published");
    expect(await status(other.id)).toBe("scheduled");
    // The cron then finds the other one.
    expect(await publishDue(db())).toBe(1);
    expect(await status(other.id)).toBe("published");
  });
});
