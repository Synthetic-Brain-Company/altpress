import { env } from "cloudflare:test";
import { beforeEach, describe, expect, it } from "vitest";
import { resetDatabase } from "../../apps/worker/test/migrate";
import {
  type Action,
  type Actor,
  decide,
  decideApproval,
  GATED_ACTIONS,
  gate,
  listApprovals,
  type Scope,
} from "../../packages/core/src/index";
import {
  activityEntries,
  approvalRequests,
  createDb,
  eq,
  posts,
} from "../../packages/db/src/index";

// Written out by hand from CLAUDE.md (Hard rules 2) and docs/TESTING.md. It does not read the
// rules in the code, so a wrong rule in the code cannot hide here.
// A failing test here means software can act without a person. Fix the code. Never the test.

const db = () => createDb(env.DB);

const owner: Actor = { type: "user", id: "usr_owner", role: "owner" };
const editor: Actor = { type: "user", id: "usr_editor", role: "editor" };
const author: Actor = { type: "user", id: "usr_author", role: "author" };
const reader: Actor = { type: "user", id: "usr_reader", role: "reader" };
const system: Actor = { type: "system" };

const EVERY_SCOPE: Scope[] = [
  "posts:read",
  "drafts:write",
  "media:write",
  "publish:request",
  "send:request",
  "subscribers:count",
  "subscribers:read",
  "stats:read",
  "approvals:read",
];
const keyWith = (...scopes: Scope[]): Actor => ({ type: "agent_key", id: "key_one", scopes });
const allScopesKey = keyWith(...EVERY_SCOPE);

const ACTIONS: Action[] = [
  "drafts.write",
  "posts.read",
  "posts.edit_any",
  "posts.publish",
  "issues.send",
  "subscribers.read",
  "subscribers.export",
  "settings.manage",
  "keys.manage",
  "approvals.read",
  "approvals.decide",
  "activity.read",
  "exports.create",
];

async function request(actor: Actor, action: (typeof GATED_ACTIONS)[number], targetId = "pst_one") {
  return gate(db(), actor, action, {
    targetType: "post",
    targetId,
    title: "A title",
    willHappen: "It goes live on the site.",
    preview: "Some text.",
  });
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

describe("the gate", () => {
  it("covers the actions that a key may only ask for", () => {
    // Every action where a key gets "needs approval" must be behind the gate, and the other way round.
    const asked = ACTIONS.filter((action) => decide(allScopesKey, action) === "needs_approval");
    expect(asked.sort()).toEqual(["issues.send", "posts.publish"]);
    expect([...GATED_ACTIONS].sort()).toEqual(["issues.send", "posts.publish"]);
  });

  for (const action of GATED_ACTIONS) {
    describe(action, () => {
      it("never lets a key run it, even with every scope", () => {
        expect(decide(allScopesKey, action)).not.toBe("allow");
        for (const scope of EVERY_SCOPE) {
          expect(decide(keyWith(scope), action), scope).not.toBe("allow");
        }
      });

      it("makes a waiting request for a key and changes nothing else", async () => {
        const before = await db().select().from(posts);
        const result = await request(allScopesKey, action);
        expect(result.outcome).toBe("waiting");
        if (result.outcome !== "waiting") return;
        expect(result.approval.status).toBe("waiting");

        const rows = await db().select().from(approvalRequests);
        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({
          kind: action,
          status: "waiting",
          decidedBy: null,
          decidedAt: null,
        });
        expect(await db().select().from(posts)).toEqual(before);
        const log = (await db().select().from(activityEntries)).map((entry) => entry.action);
        expect(log).toEqual(["approval.requested"]);
      });

      it("refuses a key that does not hold the scope, and makes no request", async () => {
        const wrong = keyWith(
          ...EVERY_SCOPE.filter((scope) => scope !== "publish:request" && scope !== "send:request"),
        );
        expect((await refusal(request(wrong, action))).code).toBe("not_allowed");
        expect(await db().select().from(approvalRequests)).toHaveLength(0);
      });

      it("refuses readers, authors and the system, and makes no request", async () => {
        for (const actor of [reader, author, system]) {
          expect((await refusal(request(actor, action))).code).toBe("not_allowed");
        }
        expect(await db().select().from(approvalRequests)).toHaveLength(0);
      });

      it("lets an owner and an editor go on, because their own confirm step is the approval", async () => {
        for (const actor of [owner, editor]) {
          expect(await request(actor, action)).toEqual({ outcome: "allowed" });
        }
        expect(await db().select().from(approvalRequests)).toHaveLength(0);
      });

      it("gives back the same request when a key asks twice", async () => {
        const first = await request(allScopesKey, action, "pst_same");
        const second = await request(allScopesKey, action, "pst_same");
        expect(first.outcome === "waiting" && second.outcome === "waiting").toBe(true);
        if (first.outcome === "waiting" && second.outcome === "waiting") {
          expect(second.approval.id).toBe(first.approval.id);
        }
        expect(await db().select().from(approvalRequests)).toHaveLength(1);
      });
    });
  }
});

describe("deciding", () => {
  async function waiting() {
    const result = await request(allScopesKey, "posts.publish");
    if (result.outcome !== "waiting") throw new Error("Expected a waiting request.");
    return result.approval.id;
  }

  it("is for people with the role only, never a key, never the system", async () => {
    const id = await waiting();
    for (const actor of [allScopesKey, author, reader, system]) {
      for (const decision of ["approved", "rejected"] as const) {
        expect((await refusal(decideApproval(db(), actor, id, decision))).code).toBe("not_allowed");
      }
    }
    const [row] = await db().select().from(approvalRequests);
    expect(row?.status).toBe("waiting");
  });

  it("records an approval once, and a second decision of either kind is a conflict", async () => {
    const id = await waiting();
    const done = await decideApproval(db(), owner, id, "approved");
    expect(done.status).toBe("approved");
    expect((await refusal(decideApproval(db(), editor, id, "approved"))).code).toBe("conflict");
    expect((await refusal(decideApproval(db(), editor, id, "rejected"))).code).toBe("conflict");
    const [row] = await db().select().from(approvalRequests);
    expect(row).toMatchObject({ status: "approved", decidedBy: "usr_owner" });
  });

  it("keeps a rejected request rejected", async () => {
    const id = await waiting();
    await decideApproval(db(), editor, id, "rejected");
    expect((await refusal(decideApproval(db(), owner, id, "approved"))).code).toBe("conflict");
    const [row] = await db().select().from(approvalRequests);
    expect(row?.status).toBe("rejected");
  });

  it("does not let a request that ran out be approved", async () => {
    const id = await waiting();
    await db()
      .update(approvalRequests)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(approvalRequests.id, id));
    expect((await refusal(decideApproval(db(), owner, id, "approved"))).code).toBe("conflict");
    const [row] = await db().select().from(approvalRequests);
    expect(row?.status).toBe("waiting");
    expect((await listApprovals(db(), owner)).items).toHaveLength(0);
  });

  it("writes every step to the activity log", async () => {
    const approved = await waiting();
    await decideApproval(db(), owner, approved, "approved");
    const result = await request(allScopesKey, "issues.send");
    if (result.outcome !== "waiting") throw new Error("Expected a waiting request.");
    await decideApproval(db(), editor, result.approval.id, "rejected");
    const log = await db().select().from(activityEntries);
    expect(log.map((entry) => entry.action).sort()).toEqual([
      "approval.approved",
      "approval.rejected",
      "approval.requested",
      "approval.requested",
    ]);
    expect(log.find((entry) => entry.action === "approval.approved")).toMatchObject({
      actorType: "user",
      actorId: "usr_owner",
      targetId: approved,
    });
  });
});
