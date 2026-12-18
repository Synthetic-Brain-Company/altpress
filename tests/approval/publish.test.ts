import { env } from "cloudflare:test";
import { beforeEach, describe, expect, it } from "vitest";
import { resetDatabase } from "../../apps/worker/test/migrate";
import {
  type Actor,
  createDraft,
  decideApproval,
  getPost,
  publishPost,
  unpublishPost,
} from "../../packages/core/src/index";
import {
  activityEntries,
  approvalRequests,
  createDb,
  eq,
  posts,
} from "../../packages/db/src/index";

// Written by hand from CLAUDE.md (Hard rules 2): a key can never make a post live. Only a person can,
// directly or by approving. A failing test here means software can publish alone. Fix the code.

const db = () => createDb(env.DB);
const owner: Actor = { type: "user", id: "usr_owner", role: "owner" };
const editor: Actor = { type: "user", id: "usr_editor", role: "editor" };
const author: Actor = { type: "user", id: "usr_author", role: "author" };
const key: Actor = {
  type: "agent_key",
  id: "key_agent",
  scopes: ["drafts:write", "posts:read", "publish:request", "approvals:read"],
};
const SCOPES = [
  "posts:read",
  "drafts:write",
  "media:write",
  "publish:request",
  "send:request",
  "subscribers:count",
  "subscribers:read",
  "stats:read",
  "approvals:read",
] as const;

async function draftFrom(actor: Actor, title = "A draft") {
  return (await createDraft(db(), actor, { title })).post;
}
async function status(id: string) {
  const [row] = await db().select().from(posts).where(eq(posts.id, id));
  return row?.status;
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

describe("publishing a post", () => {
  it("lets an owner and an editor publish at once", async () => {
    for (const actor of [owner, editor]) {
      const post = await draftFrom(actor, `By ${actor.type === "user" ? actor.role : ""}`);
      const result = await publishPost(db(), actor, post.id);
      expect(result.outcome).toBe("published");
      expect(await status(post.id)).toBe("published");
    }
  });

  it("never lets a key publish, whatever its scopes", async () => {
    const post = await draftFrom(owner);
    for (const scope of SCOPES) {
      const scoped: Actor = { type: "agent_key", id: "key_one", scopes: [scope] };
      try {
        await publishPost(db(), scoped, post.id);
      } catch {
        // A refusal is fine. Going live is not.
      }
      expect(await status(post.id), scope).toBe("draft");
    }
    const all: Actor = { type: "agent_key", id: "key_all", scopes: [...SCOPES] };
    expect((await publishPost(db(), all, post.id)).outcome).toBe("waiting");
    expect(await status(post.id)).toBe("draft");
  });

  it("makes one waiting request for a key, and asking again gives the same one", async () => {
    const post = await draftFrom(key, "Written by an agent");
    const first = await publishPost(db(), key, post.id);
    const second = await publishPost(db(), key, post.id);
    expect(first.outcome).toBe("waiting");
    expect(second.outcome).toBe("waiting");
    if (first.outcome !== "waiting" || second.outcome !== "waiting") return;
    expect(second.approval.id).toBe(first.approval.id);
    expect(first.approval.kind).toBe("posts.publish");
    expect(first.approval.targetId).toBe(post.id);
    expect(await db().select().from(approvalRequests)).toHaveLength(1);
    expect(await status(post.id)).toBe("draft");
  });

  it("a key without the scope is refused and no request is made", async () => {
    const post = await draftFrom(owner);
    const noScope: Actor = {
      type: "agent_key",
      id: "key_x",
      scopes: ["posts:read", "drafts:write"],
    };
    expect((await refusal(publishPost(db(), noScope, post.id))).code).toBe("not_allowed");
    expect(await db().select().from(approvalRequests)).toHaveLength(0);
  });

  it("goes live once when a person approves, and never when a person rejects", async () => {
    const approved = await draftFrom(key, "Approve me");
    const rejected = await draftFrom(key, "Reject me");
    const a = await publishPost(db(), key, approved.id);
    const r = await publishPost(db(), key, rejected.id);
    if (a.outcome !== "waiting" || r.outcome !== "waiting") throw new Error("Expected requests.");

    await decideApproval(db(), owner, r.approval.id, "rejected");
    expect(await status(rejected.id)).toBe("draft");

    await decideApproval(db(), editor, a.approval.id, "approved");
    expect(await status(approved.id)).toBe("published");
    // A second decision is a conflict and does not publish again.
    expect((await refusal(decideApproval(db(), owner, a.approval.id, "approved"))).code).toBe(
      "conflict",
    );
    const rows = await db()
      .select()
      .from(activityEntries)
      .where(eq(activityEntries.action, "post.published"));
    expect(rows).toHaveLength(1);
    expect(rows[0]?.actorId).toBe(editor.type === "user" ? editor.id : "");
  });

  it("does not let a key approve its own request", async () => {
    const post = await draftFrom(key);
    const result = await publishPost(db(), key, post.id);
    if (result.outcome !== "waiting") throw new Error("Expected a request.");
    expect((await refusal(decideApproval(db(), key, result.approval.id, "approved"))).code).toBe(
      "not_allowed",
    );
    expect(await status(post.id)).toBe("draft");
  });

  it("an approval for a deleted post publishes nothing", async () => {
    const post = await draftFrom(key);
    const result = await publishPost(db(), key, post.id);
    if (result.outcome !== "waiting") throw new Error("Expected a request.");
    await db().update(posts).set({ deletedAt: new Date() }).where(eq(posts.id, post.id));
    await decideApproval(db(), owner, result.approval.id, "approved");
    expect(await status(post.id)).toBe("draft");
  });

  it("an author may not publish, even their own post, unless the owner allows it", async () => {
    const post = await draftFrom(author);
    expect((await refusal(publishPost(db(), author, post.id))).code).toBe("not_allowed");
    expect(await status(post.id)).toBe("draft");
    const result = await publishPost(db(), author, post.id, { authorsMayPublish: true });
    expect(result.outcome).toBe("published");
  });

  it("an author may not publish someone else's post, even when allowed", async () => {
    const post = await draftFrom(owner);
    const error = await refusal(publishPost(db(), author, post.id, { authorsMayPublish: true }));
    expect(error.code).toBe("not_found");
    expect(await status(post.id)).toBe("draft");
  });

  it("publishing a live post again changes nothing and writes no second entry", async () => {
    const post = await draftFrom(owner);
    await publishPost(db(), owner, post.id);
    const [first] = await db().select().from(posts).where(eq(posts.id, post.id));
    await publishPost(db(), owner, post.id);
    const [second] = await db().select().from(posts).where(eq(posts.id, post.id));
    expect(second?.publishedAt).toEqual(first?.publishedAt);
    const rows = await db()
      .select()
      .from(activityEntries)
      .where(eq(activityEntries.action, "post.published"));
    expect(rows).toHaveLength(1);
  });

  it("shows the person plain text of the post in the request", async () => {
    const made = await createDraft(db(), key, {
      title: "With text",
      content: {
        type: "doc",
        content: [{ type: "paragraph", content: [{ type: "text", text: "<b>Hello</b> world" }] }],
      },
    });
    const result = await publishPost(db(), key, made.post.id);
    if (result.outcome !== "waiting") throw new Error("Expected a request.");
    expect(result.approval.preview).toContain("<b>Hello</b> world");
  });
});

describe("taking a post down", () => {
  it("is for an owner or editor only", async () => {
    const post = await draftFrom(owner);
    await publishPost(db(), owner, post.id);
    for (const actor of [author, key, { type: "system" } as Actor]) {
      expect((await refusal(unpublishPost(db(), actor, post.id))).code).toBe("not_allowed");
    }
    expect(await status(post.id)).toBe("published");
    expect((await unpublishPost(db(), editor, post.id)).status).toBe("draft");
  });

  it("is a conflict for a post that is not live", async () => {
    const post = await draftFrom(owner);
    expect((await refusal(unpublishPost(db(), owner, post.id))).code).toBe("conflict");
  });
});

describe("reading one post", () => {
  it("gives the text, and hides another author's post and deleted posts", async () => {
    const post = await draftFrom(owner, "Mine");
    expect((await getPost(db(), owner, post.id)).content).toEqual({ type: "doc", content: [] });
    expect((await refusal(getPost(db(), author, post.id))).code).toBe("not_found");
    await db().update(posts).set({ deletedAt: new Date() }).where(eq(posts.id, post.id));
    expect((await refusal(getPost(db(), owner, post.id))).code).toBe("not_found");
  });
});
