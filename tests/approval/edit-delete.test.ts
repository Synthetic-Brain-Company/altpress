import { env } from "cloudflare:test";
import { beforeEach, describe, expect, it } from "vitest";
import { resetDatabase } from "../../apps/worker/test/migrate";
import {
  type Actor,
  createDraft,
  decideApproval,
  deletePost,
  publishPost,
  updatePost,
} from "../../packages/core/src/index";
import {
  activityEntries,
  approvalRequests,
  createDb,
  eq,
  posts,
} from "../../packages/db/src/index";

// Written by hand from CLAUDE.md (Hard rules 2). Changing or deleting a post must never let a
// person approve text they did not see, and a key can never change a live post or delete anything.
// A failing test here means software can change what is live. Fix the code. Never the test.

const db = () => createDb(env.DB);
const owner: Actor = { type: "user", id: "usr_owner", role: "owner" };
const editor: Actor = { type: "user", id: "usr_editor", role: "editor" };
const author: Actor = { type: "user", id: "usr_author", role: "author" };
const otherAuthor: Actor = { type: "user", id: "usr_author2", role: "author" };
const key: Actor = {
  type: "agent_key",
  id: "key_agent",
  scopes: ["drafts:write", "posts:read", "publish:request", "approvals:read"],
};
const otherKey: Actor = { type: "agent_key", id: "key_other", scopes: ["drafts:write"] };
const system: Actor = { type: "system" };

async function draftFrom(actor: Actor, title = "A draft") {
  return (await createDraft(db(), actor, { title })).post;
}
async function row(id: string) {
  const [found] = await db().select().from(posts).where(eq(posts.id, id));
  return found;
}
async function refusal(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    return error as { code: string };
  }
  throw new Error("Expected a refusal.");
}

beforeEach(resetDatabase);

describe("editing a post", () => {
  it("lets an owner and an editor change any post, live or not, and keeps the slug of a live post", async () => {
    const post = await draftFrom(author, "Original title");
    for (const actor of [owner, editor]) {
      const changed = await updatePost(db(), actor, post.id, {
        title: `By ${actor.type}`.slice(0, 20),
      });
      // The address of a draft that was never live follows its title (D-156).
      expect(changed.slug).toBe("by-user");
    }
    await publishPost(db(), owner, post.id);
    const renamed = await updatePost(db(), editor, post.id, { title: "A new headline" });
    expect(renamed.slug).toBe("by-user");
    const live = await updatePost(db(), editor, post.id, { subtitle: "Fixed a typo" });
    expect(live.status).toBe("published");
    expect(live.subtitle).toBe("Fixed a typo");
  });

  it("lets an author or a key change only a draft they made, never a live post", async () => {
    const mine = await draftFrom(author);
    expect((await updatePost(db(), author, mine.id, { title: "New" })).title).toBe("New");
    const keys = await draftFrom(key);
    expect((await updatePost(db(), key, keys.id, { title: "New" })).title).toBe("New");

    // Someone else's draft: an author does not see it, a key is refused.
    expect((await refusal(updatePost(db(), otherAuthor, mine.id, { title: "X" }))).code).toBe(
      "not_found",
    );
    expect((await refusal(updatePost(db(), otherKey, keys.id, { title: "X" }))).code).toBe(
      "not_allowed",
    );
    const personsDraft = await draftFrom(owner, "A person's draft");
    expect((await refusal(updatePost(db(), key, personsDraft.id, { title: "X" }))).code).toBe(
      "not_allowed",
    );
    expect((await row(personsDraft.id))?.title).toBe("A person's draft");

    // A live post is closed to them, even their own.
    await publishPost(db(), owner, mine.id);
    await publishPost(db(), owner, keys.id);
    expect((await refusal(updatePost(db(), author, mine.id, { title: "Live edit" }))).code).toBe(
      "not_allowed",
    );
    expect((await refusal(updatePost(db(), key, keys.id, { title: "Live edit" }))).code).toBe(
      "not_allowed",
    );
    expect((await row(keys.id))?.title).toBe("New");
  });

  it("refuses a key without drafts:write and the system", async () => {
    const post = await draftFrom(owner);
    const reader: Actor = {
      type: "agent_key",
      id: "key_r",
      scopes: ["posts:read", "publish:request"],
    };
    expect((await refusal(updatePost(db(), reader, post.id, { title: "X" }))).code).toBe(
      "not_allowed",
    );
    expect((await refusal(updatePost(db(), system, post.id, { title: "X" }))).code).toBe(
      "not_allowed",
    );
    expect((await row(post.id))?.title).toBe("A draft");
  });

  it("closes a waiting publish request, so the old text can never be approved", async () => {
    const post = await draftFrom(key, "Before");
    const asked = await publishPost(db(), key, post.id);
    if (asked.outcome !== "waiting") throw new Error("Expected a request.");

    await updatePost(db(), key, post.id, { title: "After" });
    const [request] = await db().select().from(approvalRequests);
    expect(request?.status).toBe("rejected");
    // Approving it now is a conflict and publishes nothing.
    expect((await refusal(decideApproval(db(), owner, asked.approval.id, "approved"))).code).toBe(
      "conflict",
    );
    expect((await row(post.id))?.status).toBe("draft");

    // Asking again makes a new request with the new text.
    const again = await publishPost(db(), key, post.id);
    if (again.outcome !== "waiting") throw new Error("Expected a request.");
    expect(again.approval.id).not.toBe(asked.approval.id);
    expect(again.approval.title).toBe("After");
  });

  it("closes only the requests about the post that changed", async () => {
    const edited = await draftFrom(key, "Edited");
    const untouched = await draftFrom(key, "Untouched");
    await publishPost(db(), key, edited.id);
    const other = await publishPost(db(), key, untouched.id);
    if (other.outcome !== "waiting") throw new Error("Expected a request.");
    await updatePost(db(), key, edited.id, { title: "Edited again" });
    await deletePost(db(), owner, edited.id);
    const rows = await db()
      .select()
      .from(approvalRequests)
      .where(eq(approvalRequests.id, other.approval.id));
    expect(rows[0]?.status).toBe("waiting");
  });

  it("closes the request when a person edits too, and writes it in the activity log", async () => {
    const post = await draftFrom(key);
    await publishPost(db(), key, post.id);
    await updatePost(db(), editor, post.id, { content: { type: "doc", content: [] } });
    const entries = await db()
      .select()
      .from(activityEntries)
      .where(eq(activityEntries.action, "post.updated"));
    expect(entries).toHaveLength(1);
    expect(JSON.parse(entries[0]?.details ?? "{}")).toEqual({
      fields: ["content"],
      cancelledRequests: 1,
    });
  });

  it("refuses a bad body and a body with nothing in it", async () => {
    const post = await draftFrom(owner);
    expect((await refusal(updatePost(db(), owner, post.id, {}))).code).toBe("invalid_input");
    expect((await refusal(updatePost(db(), owner, post.id, { title: "   " }))).code).toBe(
      "invalid_input",
    );
    expect(
      (await refusal(updatePost(db(), owner, post.id, { content: { type: "html" } }))).code,
    ).toBe("invalid_input");
    expect((await row(post.id))?.title).toBe("A draft");
  });
});

describe("deleting a post", () => {
  it("is for an owner or editor only, and never for a key, an author or the system", async () => {
    const post = await draftFrom(author);
    for (const actor of [author, key, system]) {
      expect((await refusal(deletePost(db(), actor, post.id))).code).toBe("not_allowed");
    }
    expect((await row(post.id))?.deletedAt).toBeNull();
    await deletePost(db(), editor, post.id);
    expect((await row(post.id))?.deletedAt).not.toBeNull();
  });

  it("hides the post, keeps the row, and a second delete is not found", async () => {
    const post = await draftFrom(owner);
    await publishPost(db(), owner, post.id);
    await deletePost(db(), owner, post.id);
    expect(await db().select().from(posts)).toHaveLength(1);
    expect((await refusal(deletePost(db(), owner, post.id))).code).toBe("not_found");
    expect((await refusal(publishPost(db(), owner, post.id))).code).toBe("not_found");
  });

  it("closes a waiting publish request and writes the activity entry", async () => {
    const post = await draftFrom(key);
    const asked = await publishPost(db(), key, post.id);
    if (asked.outcome !== "waiting") throw new Error("Expected a request.");
    await deletePost(db(), owner, post.id);
    expect((await refusal(decideApproval(db(), owner, asked.approval.id, "approved"))).code).toBe(
      "conflict",
    );
    const entries = await db()
      .select()
      .from(activityEntries)
      .where(eq(activityEntries.action, "post.deleted"));
    expect(entries).toHaveLength(1);
  });
});
