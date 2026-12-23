import { env } from "cloudflare:test";
import {
  findOldLinkSlug,
  MAX_OLD_PATH_LENGTH,
  normalizeOldPath,
  saveImportedRedirect,
} from "@altpress/core";
import { createDb, eq, postRedirects, posts } from "@altpress/db";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { withOldLinks } from "../src/old-links";
import { resetDatabase } from "./migrate";

const owner = { type: "user", id: "usr_00000000000000000000000a", role: "owner" } as const;
const editor = { type: "user", id: "usr_00000000000000000000000b", role: "editor" } as const;
const key = {
  type: "agent_key",
  id: "key_000000000000000000000001",
  scopes: ["drafts:write"],
} as const;
const db = () => createDb(env.DB);

async function makePost(slug: string, status: "draft" | "scheduled" | "published" = "published") {
  const [row] = await db()
    .insert(posts)
    .values({
      title: slug,
      slug,
      content: '{"type":"doc","content":[]}',
      status,
      publishedAt: status === "published" ? new Date() : null,
      createdByType: "user",
      createdById: owner.id,
    })
    .returning();
  return row?.id ?? "";
}

const notFound = () => new Response("not found", { status: 404 });
const site = (inner: () => Response | Promise<Response> = notFound) =>
  withOldLinks(async () => inner());
const ask = (handler: ReturnType<typeof site>, path: string, method = "GET") =>
  handler(
    new Request(`https://news.example.test${path}`, { method }),
    env as unknown as Env,
    {} as ExecutionContext,
  );

beforeEach(async () => {
  await resetDatabase();
});

describe("normalizeOldPath", () => {
  it("keeps a plain path and drops the trailing slash", () => {
    expect(normalizeOldPath("/p/my-post")).toBe("/p/my-post");
    expect(normalizeOldPath("/p/my-post/")).toBe("/p/my-post");
    expect(normalizeOldPath("/2020/05/a-post.html")).toBe("/2020/05/a-post.html");
    expect(normalizeOldPath("/p/Caf\u00e9")).toBe("/p/Caf\u00e9");
    expect(normalizeOldPath(`/${"a".repeat(MAX_OLD_PATH_LENGTH - 1)}`)).not.toBeNull();
  });

  it("refuses anything else", () => {
    for (const bad of [
      "",
      "/",
      "//",
      "p/my-post",
      "https://example.test/p/x",
      "//evil.test/x",
      "/p//x",
      "/p/../x",
      "/p/./x",
      "/p/a b",
      "/p/a\u0000b",
      "/p/a\\b",
      "/p/x?y=1",
      "/p/x#top",
      `/${"a".repeat(MAX_OLD_PATH_LENGTH)}`,
    ]) {
      expect(normalizeOldPath(bad), JSON.stringify(bad)).toBeNull();
    }
  });
});

describe("saveImportedRedirect and findOldLinkSlug", () => {
  it("goes to a live post", async () => {
    const id = await makePost("new-address");
    expect(await saveImportedRedirect(db(), owner, id, "/p/old-address")).toBe(true);
    expect(await findOldLinkSlug(db(), "/p/old-address")).toBe("new-address");
    expect(await findOldLinkSlug(db(), "/p/old-address/")).toBe("new-address");
    expect(await findOldLinkSlug(db(), "/p/other")).toBeNull();
    expect(await findOldLinkSlug(db(), "/P/old-address")).toBeNull();
  });

  it("is not found while the post is a draft, scheduled or in the trash", async () => {
    for (const status of ["draft", "scheduled"] as const) {
      const id = await makePost(`post-${status}`, status);
      await saveImportedRedirect(db(), owner, id, `/p/${status}`);
      expect(await findOldLinkSlug(db(), `/p/${status}`), status).toBeNull();
    }
    const live = await makePost("was-live");
    await saveImportedRedirect(db(), owner, live, "/p/was-live");
    expect(await findOldLinkSlug(db(), "/p/was-live")).toBe("was-live");
    await db().update(posts).set({ deletedAt: new Date() }).where(eq(posts.id, live));
    expect(await findOldLinkSlug(db(), "/p/was-live")).toBeNull();
    await db().update(posts).set({ deletedAt: null, status: "draft" }).where(eq(posts.id, live));
    expect(await findOldLinkSlug(db(), "/p/was-live")).toBeNull();
  });

  it("follows the post when its slug changes", async () => {
    const id = await makePost("first-slug");
    await saveImportedRedirect(db(), owner, id, "/p/old");
    await db().update(posts).set({ slug: "second-slug" }).where(eq(posts.id, id));
    expect(await findOldLinkSlug(db(), "/p/old")).toBe("second-slug");
  });

  it("keeps the first post for a path, and says no to a path it does not keep", async () => {
    const first = await makePost("one");
    const second = await makePost("two");
    expect(await saveImportedRedirect(db(), owner, first, "/p/same")).toBe(true);
    expect(await saveImportedRedirect(db(), owner, second, "/p/same")).toBe(true);
    expect(await findOldLinkSlug(db(), "/p/same")).toBe("one");
    expect(await saveImportedRedirect(db(), owner, first, "/p/a b")).toBe(false);
    expect(await findOldLinkSlug(db(), "not a path")).toBeNull();
    expect(await db().select().from(postRedirects)).toHaveLength(1);
  });

  it("goes away with the post", async () => {
    const id = await makePost("gone");
    await saveImportedRedirect(db(), owner, id, "/p/gone");
    await db().delete(posts).where(eq(posts.id, id));
    expect(await db().select().from(postRedirects)).toHaveLength(0);
  });

  it("is for the owner only", async () => {
    const id = await makePost("x");
    for (const actor of [editor, key, { type: "system" } as const]) {
      await expect(saveImportedRedirect(db(), actor, id, "/p/x")).rejects.toMatchObject({
        code: "not_allowed",
      });
    }
    expect(await db().select().from(postRedirects)).toHaveLength(0);
  });
});

describe("withOldLinks", () => {
  it("sends a permanent redirect to the post when the site had no page", async () => {
    const id = await makePost("new-address");
    await saveImportedRedirect(db(), owner, id, "/p/old-address");
    const res = await ask(site(), "/p/old-address");
    expect(res.status).toBe(301);
    expect(res.headers.get("location")).toBe("/new-address");
    expect(res.headers.get("cache-control")).toBe("public, max-age=300");
    expect(await res.text()).toBe("");
    expect((await ask(site(), "/p/old-address/")).status).toBe(301);
    expect((await ask(site(), "/p/old-address", "HEAD")).status).toBe(301);
  });

  it("reads a path with escaped letters, and escapes the new address", async () => {
    const id = await makePost("caf\u00e9-post");
    await saveImportedRedirect(db(), owner, id, "/p/caf\u00e9");
    const res = await ask(site(), "/p/caf%C3%A9");
    expect(res.headers.get("location")).toBe("/caf%C3%A9-post");
    expect((await ask(site(), "/p/%E0%A4%A")).status).toBe(404);
  });

  it("leaves a page of the site alone, and does not even ask the database", async () => {
    const id = await makePost("real");
    await saveImportedRedirect(db(), owner, id, "/p/old");
    const page = new Response("a page", { status: 200 });
    const prepare = vi.fn();
    const spy = { ...env, DB: { prepare } } as unknown as Env;
    const res = await withOldLinks(async () => page)(
      new Request("https://news.example.test/p/old"),
      spy,
      {} as ExecutionContext,
    );
    expect(res).toBe(page);
    expect(prepare).not.toHaveBeenCalled();
  });

  it("only changes a not found answer to a GET or HEAD", async () => {
    const id = await makePost("real");
    await saveImportedRedirect(db(), owner, id, "/p/old");
    const post = await ask(site(), "/p/old", "POST");
    expect(post.status).toBe(404);
    for (const status of [403, 500]) {
      const res = await ask(
        site(() => new Response("x", { status })),
        "/p/old",
      );
      expect(res.status).toBe(status);
    }
  });

  it("gives the not found answer when nothing matches, or the lookup fails", async () => {
    const original = notFound();
    const res = await withOldLinks(async () => original)(
      new Request("https://news.example.test/p/none"),
      env as unknown as Env,
      {} as ExecutionContext,
    );
    expect(res).toBe(original);
    const broken = {
      ...env,
      DB: {
        prepare() {
          throw new Error("no database");
        },
      },
    } as unknown as Env;
    const failed = notFound();
    const same = await withOldLinks(async () => failed)(
      new Request("https://news.example.test/p/none"),
      broken,
      {} as ExecutionContext,
    );
    expect(same).toBe(failed);
  });

  it("does not redirect a draft", async () => {
    const id = await makePost("draft-post", "draft");
    await saveImportedRedirect(db(), owner, id, "/p/draft-post");
    expect((await ask(site(), "/p/draft-post")).status).toBe(404);
  });
});
