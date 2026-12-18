import { env } from "cloudflare:test";
import {
  type Actor,
  authenticateAgentKey,
  bumpContentVersion,
  createAgentKey,
  createDraft,
  decideApproval,
  deletePost,
  listApprovals,
  publishDue,
  publishPost,
  readContentVersion,
  saveSiteDesign,
  saveSiteName,
  setSetting,
  unpublishPost,
  updatePost,
} from "@altpress/core";
import { createDb, type Db, eq, posts } from "@altpress/db";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetDatabase } from "./migrate";

const db = () => createDb(env.DB);
const owner: Actor = { type: "user", id: "usr_00000000000000000000000a", role: "owner" };

beforeEach(resetDatabase);

async function draft(title = "A post") {
  return (await createDraft(db(), owner, { title })).post;
}
async function live(title = "A live post") {
  const post = await draft(title);
  await publishPost(db(), owner, post.id);
  return post;
}

describe("the content version", () => {
  it("starts at zero and goes up by one each time", async () => {
    expect(await readContentVersion(db())).toBe(0);
    await bumpContentVersion(db());
    await bumpContentVersion(db());
    expect(await readContentVersion(db())).toBe(2);
  });

  it("goes up when a post goes live", async () => {
    await live();
    expect(await readContentVersion(db())).toBe(1);
  });

  it("goes up when a person approves a key's request to publish", async () => {
    const made = await createAgentKey(db(), owner, {
      name: "k",
      scopes: ["drafts:write", "publish:request", "approvals:read"],
    });
    const agent = (await authenticateAgentKey(db(), made.secret)) as Actor;
    const post = (await createDraft(db(), agent, { title: "Agent post" })).post;
    await publishPost(db(), agent, post.id);
    expect(await readContentVersion(db())).toBe(0);
    const waiting = (await listApprovals(db(), owner, { status: "waiting" })).items[0];
    await decideApproval(db(), owner, waiting?.id ?? "", "approved");
    expect(await readContentVersion(db())).toBe(1);
  });

  it("goes up when a scheduled post goes live, and not when nothing is due", async () => {
    const post = await draft();
    await publishPost(db(), owner, post.id, { scheduledAt: new Date(Date.now() + 3_600_000) });
    expect(await publishDue(db())).toBe(0);
    expect(await readContentVersion(db())).toBe(0);
    await db()
      .update(posts)
      .set({ scheduledAt: new Date(Date.now() - 1000) })
      .where(eq(posts.id, post.id));
    expect(await publishDue(db())).toBe(1);
    expect(await readContentVersion(db())).toBe(1);
    // A second run changes nothing, so the version stays.
    expect(await publishDue(db())).toBe(0);
    expect(await readContentVersion(db())).toBe(1);
  });

  it("goes up when a live post is taken down, edited or deleted", async () => {
    const a = await live("One");
    expect(await readContentVersion(db())).toBe(1);
    await updatePost(db(), owner, a.id, { title: "One, edited" });
    expect(await readContentVersion(db())).toBe(2);
    await unpublishPost(db(), owner, a.id);
    expect(await readContentVersion(db())).toBe(3);
    const b = await live("Two");
    expect(await readContentVersion(db())).toBe(4);
    await deletePost(db(), owner, b.id);
    expect(await readContentVersion(db())).toBe(5);
  });

  it("stays the same for work on drafts", async () => {
    const post = await draft();
    await updatePost(db(), owner, post.id, { title: "Changed" });
    await deletePost(db(), owner, (await draft("Other")).id);
    expect(await readContentVersion(db())).toBe(0);
  });

  it("goes up when the site's name, design or any setting changes", async () => {
    await saveSiteName(db(), owner, "Small Print");
    expect(await readContentVersion(db())).toBe(1);
    await saveSiteDesign(db(), owner, { accent: "teal" });
    expect(await readContentVersion(db())).toBe(2);
    await setSetting(db(), owner, "email.fromname", "Someone");
    expect(await readContentVersion(db())).toBe(3);
  });

  it("cannot be set as a setting", async () => {
    await expect(setSetting(db(), owner, "content_version", 99)).rejects.toMatchObject({
      code: "invalid_input",
    });
    expect(await readContentVersion(db())).toBe(0);
  });

  it("does not stop a change that was saved if the version cannot go up", async () => {
    const broken = {
      insert() {
        throw new Error("database down");
      },
    } as unknown as Db;
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(bumpContentVersion(broken)).resolves.toBeUndefined();
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });
});
