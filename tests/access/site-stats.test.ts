import { env } from "cloudflare:test";
import { beforeEach, describe, expect, it } from "vitest";
import { resetDatabase } from "../../apps/worker/test/migrate";
import { type Actor, CoreError, loadSiteStats, type Scope } from "../../packages/core/src/index";
import { createDb } from "../../packages/db/src/index";

// Written by hand from docs/API.md > Analytics: the numbers of the site (visitors, pages, where
// readers came from) are for the owner and editors. Agents get no access yet (phase 2), whatever
// scopes their key has, so a key with `stats:read` is refused too.

const user = (role: "owner" | "editor" | "author" | "reader"): Actor => ({
  type: "user",
  id: `usr_${role}`,
  role,
});
const keyWith = (...scopes: Scope[]): Actor => ({ type: "agent_key", id: "key_one", scopes });
const ALL_SCOPES: Scope[] = [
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
const db = () => createDb(env.DB);

beforeEach(async () => {
  await resetDatabase();
});

describe("reading the site numbers", () => {
  it("is allowed for the owner and an editor", async () => {
    for (const role of ["owner", "editor"] as const) {
      await expect(loadSiteStats(db(), user(role), "30d"), role).resolves.toBeTruthy();
    }
  });

  it("is refused for an author, a reader and the system", async () => {
    for (const actor of [user("author"), user("reader"), { type: "system" } as const]) {
      const problem = await loadSiteStats(db(), actor, "30d").catch((error) => error);
      expect(problem).toBeInstanceOf(CoreError);
      expect((problem as CoreError).code).toBe("not_allowed");
    }
  });

  it("is refused for every key, even one with every scope", async () => {
    for (const actor of [...ALL_SCOPES.map((scope) => keyWith(scope)), keyWith(...ALL_SCOPES)]) {
      const problem = await loadSiteStats(db(), actor, "30d").catch((error) => error);
      expect(problem).toBeInstanceOf(CoreError);
      expect((problem as CoreError).code).toBe("not_allowed");
    }
  });
});
