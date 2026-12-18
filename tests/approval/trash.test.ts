import { env } from "cloudflare:test";
import { beforeEach, describe, expect, it } from "vitest";
import { resetDatabase } from "../../apps/worker/test/migrate";
import {
  type Actor,
  createDraft,
  deletePost,
  listTrash,
  publishPost,
  purgeTrash,
  restorePost,
} from "../../packages/core/src/index";
import { createDb, eq, posts } from "../../packages/db/src/index";

// Written by hand from CLAUDE.md (Hard rules 2). A deleted post can come back only when a person
// asks, and it never comes back live. Software can never empty the trash early.
// A failing test here means software can bring back or remove a post. Fix the code. Never the test.

const db = () => createDb(env.DB);
const owner: Actor = { type: "user", id: "usr_owner", role: "owner" };
const editor: Actor = { type: "user", id: "usr_editor", role: "editor" };
const author: Actor = { type: "user", id: "usr_author", role: "author" };
const key: Actor = {
  type: "agent_key",
  id: "key_agent",
  scopes: ["drafts:write", "posts:read", "publish:request", "approvals:read"],
};
const system: Actor = { type: "system" };

async function refusal(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    return error as { code: string };
  }
  throw new Error("Expected a refusal.");
}
async function row(id: string) {
  const [found] = await db().select().from(posts).where(eq(posts.id, id));
  return found;
}

beforeEach(resetDatabase);

describe("the trash", () => {
  it("is closed to a key, an author and the system", async () => {
    const { post } = await createDraft(db(), owner, { title: "Gone" });
    await deletePost(db(), owner, post.id);
    for (const actor of [key, author, system]) {
      expect((await refusal(listTrash(db(), actor))).code).toBe("not_allowed");
      expect((await refusal(restorePost(db(), actor, post.id))).code).toBe("not_allowed");
    }
    expect((await row(post.id))?.deletedAt).not.toBeNull();
  });

  it("brings a deleted live post back as a draft, never live", async () => {
    const { post } = await createDraft(db(), owner, { title: "Was live" });
    await publishPost(db(), owner, post.id);
    await deletePost(db(), owner, post.id);
    for (const actor of [owner, editor]) {
      const back = await restorePost(db(), actor, post.id);
      expect(back).toMatchObject({ status: "draft", delivery: "none", publishedAt: null });
      expect((await row(post.id))?.status).toBe("draft");
      await deletePost(db(), owner, post.id);
    }
  });

  it("leaves a post alone that was deleted less than 30 days ago", async () => {
    const { post } = await createDraft(db(), owner, { title: "Recent" });
    await deletePost(db(), owner, post.id);
    expect(await purgeTrash(db(), new Date(Date.now() + 29 * 86_400_000))).toBe(0);
    expect(await row(post.id)).toBeDefined();
    expect(await purgeTrash(db(), new Date(Date.now() + 31 * 86_400_000))).toBe(1);
    expect(await row(post.id)).toBeUndefined();
  });
});
