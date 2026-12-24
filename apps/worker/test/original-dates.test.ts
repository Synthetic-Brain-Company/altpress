import { env } from "cloudflare:test";
import { createAuth } from "@altpress/auth";
import {
  createAgentKey,
  createDraft,
  getPublishedPost,
  importDraft,
  importedDate,
  listPublishedPosts,
  publishDue,
  publishPost,
  saveImportedDate,
  unpublishPost,
} from "@altpress/core";
import { createDb, eq, posts, user } from "@altpress/db";
import { createTestOutbox } from "@altpress/email";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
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
const owner = { type: "user", id: "usr_00000000000000000000000a", role: "owner" } as const;
const editor = { type: "user", id: "usr_00000000000000000000000b", role: "editor" } as const;
const key = {
  type: "agent_key",
  id: "key_000000000000000000000001",
  scopes: ["drafts:write"],
} as const;
const OLD = "2019-03-01T08:00:00.000Z";

async function imported(title: string, date: unknown = OLD, key_ = title) {
  const { post } = await importDraft(db(), owner, {
    sourceKey: `test:${key_}`,
    title,
    originalPublishedAt: date,
  });
  return post;
}
const row = async (id: string) => {
  const [found] = await db().select().from(posts).where(eq(posts.id, id));
  return found;
};

beforeEach(async () => {
  await resetDatabase();
});

describe("importedDate", () => {
  const now = new Date("2026-12-23T12:00:00Z");

  it("takes a real date as a text or a Date", () => {
    expect(importedDate(OLD, now)?.toISOString()).toBe(OLD);
    expect(importedDate(new Date(OLD), now)?.toISOString()).toBe(OLD);
    expect(importedDate("2019-03-01", now)?.toISOString()).toBe("2019-03-01T00:00:00.000Z");
  });

  it("keeps the edges: 1 January 1990 and the present moment", () => {
    expect(importedDate("1990-01-01T00:00:00.000Z", now)).not.toBeNull();
    expect(importedDate("1989-12-31T23:59:59.999Z", now)).toBeNull();
    expect(importedDate(now, now)).not.toBeNull();
    expect(importedDate("2026-12-23T12:00:00.001Z", now)).toBeNull();
  });

  it("leaves out anything else", () => {
    for (const bad of [
      null,
      undefined,
      "",
      "not a date",
      1_551_427_200_000,
      {},
      [],
      new Date("x"),
    ]) {
      expect(importedDate(bad, now), String(bad)).toBeNull();
    }
  });
});

describe("a post that goes live", () => {
  it("keeps the date it had on its old site", async () => {
    const post = await imported("Old post");
    expect(post.originalPublishedAt?.toISOString()).toBe(OLD);
    expect(post.publishedAt).toBeNull();
    const before = Date.now();
    await publishPost(db(), owner, post.id);
    expect((await row(post.id))?.publishedAt?.toISOString()).toBe(OLD);
    expect((await row(post.id))?.originalPublishedAt?.toISOString()).toBe(OLD);
    const live = await getPublishedPost(db(), (await row(post.id))?.slug ?? "");
    expect(live?.publishedAt.toISOString()).toBe(OLD);
    expect(Date.now()).toBeGreaterThanOrEqual(before);
  });

  it("gets today's time when it has no old date, and for every post that is not imported", async () => {
    const plain = await imported("No date", null);
    const normal = (await createDraft(db(), owner, { title: "Normal" })).post;
    expect(normal.originalPublishedAt).toBeNull();
    const before = Date.now();
    await publishPost(db(), owner, plain.id);
    await publishPost(db(), owner, normal.id);
    for (const id of [plain.id, normal.id]) {
      const at = (await row(id))?.publishedAt?.getTime() ?? 0;
      expect(at).toBeGreaterThanOrEqual(before);
      expect(at).toBeLessThanOrEqual(Date.now());
    }
  });

  it("is never dated in the future, even if a bad date got into the database", async () => {
    const post = await imported("Future");
    await db()
      .update(posts)
      .set({ originalPublishedAt: new Date(Date.now() + 86_400_000 * 30) })
      .where(eq(posts.id, post.id));
    const before = Date.now();
    await publishPost(db(), owner, post.id);
    const at = (await row(post.id))?.publishedAt?.getTime() ?? 0;
    expect(at).toBeGreaterThanOrEqual(before);
    expect(at).toBeLessThanOrEqual(Date.now());
  });

  it("keeps the old date when it is taken down and published again", async () => {
    const post = await imported("Again");
    await publishPost(db(), owner, post.id);
    await unpublishPost(db(), owner, post.id);
    expect((await row(post.id))?.publishedAt).toBeNull();
    expect((await row(post.id))?.originalPublishedAt?.toISOString()).toBe(OLD);
    await publishPost(db(), owner, post.id);
    expect((await row(post.id))?.publishedAt?.toISOString()).toBe(OLD);
  });

  it("keeps the old date when it is published by the schedule", async () => {
    const post = await imported("Scheduled");
    await publishPost(db(), owner, post.id, { scheduledAt: new Date(Date.now() + 60_000) });
    expect((await row(post.id))?.status).toBe("scheduled");
    expect(await publishDue(db(), new Date(Date.now() + 120_000))).toBe(1);
    expect((await row(post.id))?.status).toBe("published");
    expect((await row(post.id))?.publishedAt?.toISOString()).toBe(OLD);
  });

  it("sits in the list by its old date, below a newer post", async () => {
    const old = await imported("Old one");
    const fresh = (await createDraft(db(), owner, { title: "Fresh one" })).post;
    await publishPost(db(), owner, fresh.id);
    await publishPost(db(), owner, old.id);
    const list = await listPublishedPosts(db(), {});
    expect(list.items.map((item) => item.title)).toEqual(["Fresh one", "Old one"]);
  });
});

describe("importDraft", () => {
  it("leaves out a date that cannot be used, and the post is still made", async () => {
    for (const bad of [
      "nonsense",
      "1980-01-01T00:00:00Z",
      new Date(Date.now() + 86_400_000).toISOString(),
      42,
    ]) {
      const post = await imported(`Bad ${String(bad)}`, bad);
      expect(post.originalPublishedAt, String(bad)).toBeNull();
    }
  });
});

describe("saveImportedDate", () => {
  it("gives a draft its old date", async () => {
    const post = await imported("Late date", null);
    expect(await saveImportedDate(db(), owner, post.id, OLD)).toBe(true);
    expect((await row(post.id))?.originalPublishedAt?.toISOString()).toBe(OLD);
  });

  it("does not replace a date that is there, and does not touch a live post, a trashed post or a bad date", async () => {
    const dated = await imported("Dated");
    expect(await saveImportedDate(db(), owner, dated.id, "2018-01-01T00:00:00Z")).toBe(false);
    expect((await row(dated.id))?.originalPublishedAt?.toISOString()).toBe(OLD);

    const live = await imported("Live", null);
    await publishPost(db(), owner, live.id);
    expect(await saveImportedDate(db(), owner, live.id, OLD)).toBe(false);
    expect((await row(live.id))?.originalPublishedAt).toBeNull();

    const trashed = await imported("Trashed", null);
    await db().update(posts).set({ deletedAt: new Date() }).where(eq(posts.id, trashed.id));
    expect(await saveImportedDate(db(), owner, trashed.id, OLD)).toBe(false);

    const open = await imported("Open", null);
    expect(await saveImportedDate(db(), owner, open.id, "nonsense")).toBe(false);
    expect(await saveImportedDate(db(), owner, "pst_missing", OLD)).toBe(false);
  });

  it("is for the owner only", async () => {
    const post = await imported("Guarded", null);
    for (const actor of [editor, key, { type: "system" } as const]) {
      await expect(saveImportedDate(db(), actor, post.id, OLD)).rejects.toMatchObject({
        code: "not_allowed",
      });
    }
    expect((await row(post.id))?.originalPublishedAt).toBeNull();
  });
});

describe("the API", () => {
  async function signIn(email: string, role: "owner" | "editor") {
    await db().insert(user).values({ name: "Example Person", email, emailVerified: true, role });
    const outbox = createTestOutbox({ ENV: "test" });
    const auth = createAuth({ db: db(), email: outbox, secret: AUTH_SECRET, baseURL: BASE_URL });
    const headers = new Headers({ origin: BASE_URL, host: "localhost:8787" });
    await auth.api.signInMagicLink({ body: { email }, headers });
    const url = outbox.messages.at(-1)?.text.match(/https?:\/\/\S+/)?.[0] ?? "";
    const token = new URL(url || BASE_URL).searchParams.get("token") ?? "";
    const response = await auth.api.magicLinkVerify({
      query: { token },
      headers,
      asResponse: true,
    });
    return response.headers
      .getSetCookie()
      .map((line) => line.split(";")[0])
      .filter((pair) => pair?.includes("session_token"))
      .join("; ");
  }
  const call = (
    app: ReturnType<typeof createApp>,
    path: string,
    init: RequestInit & { cookie?: string },
  ) =>
    app.request(
      `${BASE_URL}${path}`,
      {
        ...init,
        headers: {
          cookie: init.cookie ?? "",
          "content-type": "application/json",
          origin: BASE_URL,
        },
      },
      testEnv,
    );

  it("shows the old date of an imported post, and nobody can set it from outside", async () => {
    const app = createApp();
    const cookie = await signIn("owner@example.test", "owner");
    const post = await imported("Shown");
    const shown = (await (await call(app, `/api/v1/posts/${post.id}`, { cookie })).json()) as {
      originalPublishedAt: string | null;
    };
    expect(shown.originalPublishedAt).toBe(OLD);

    const made = await call(app, "/api/v1/posts", {
      method: "POST",
      cookie,
      body: JSON.stringify({ title: "From the API", originalPublishedAt: OLD }),
    });
    expect(made.status).toBe(400);
    expect(((await made.json()) as { error: { code: string } }).error.code).toBe("invalid_input");

    const agent = await createAgentKey(db(), owner, { name: "Key", scopes: ["drafts:write"] });
    const byKey = await app.request(
      `${BASE_URL}/api/v1/posts`,
      {
        method: "POST",
        headers: { authorization: `Bearer ${agent.secret}`, "content-type": "application/json" },
        body: JSON.stringify({ title: "From a key", originalPublishedAt: OLD }),
      },
      testEnv,
    );
    expect(byKey.status).toBe(400);
    expect(await db().select().from(posts)).toHaveLength(1);
  });
});
