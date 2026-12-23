import { env } from "cloudflare:test";
import { listIssues, saveEmailLinks, saveEmailSettings, saveResendKey } from "@altpress/core";
import { createKeyRing } from "@altpress/crypto";
import { createDb, emailLinks, eq, issues, posts, subscribers } from "@altpress/db";
import type { BroadcastInput, ResendBroadcasts } from "@altpress/email";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { createSendLock, type LockPhase } from "../src/send-lock";
import { type LockClient, runSendIssue, type SendDeps } from "../src/send-workflow";
import { resetDatabase } from "./migrate";
import { addTopic } from "./topic";

const BASE_URL = "http://localhost:8787";
const MASTER_KEY = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
const RING = createKeyRing([{ version: 1, key: MASTER_KEY }]);
const OWNER_ID = "usr_00000000000000000000000a";
const owner = { type: "user", id: OWNER_ID, role: "owner" } as const;
const testEnv = { ...env, MASTER_KEY, SITE_URL: "https://news.example.test" } as unknown as Env;
const db = () => createDb(env.DB);
const app = createApp();
const READER =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148";
const TARGET = "https://other.example.test/story?a=1&b=2";

let counter = 0;
async function addIssue(sentAt: Date | null = new Date(Date.now() - 3_600_000)) {
  counter += 1;
  const postId = `pst_${String(counter).padStart(24, "0")}`;
  await db()
    .insert(posts)
    .values({
      id: postId,
      title: "A post",
      slug: `a-post-${counter}`,
      content: JSON.stringify({
        type: "doc",
        content: [
          {
            type: "paragraph",
            content: [
              {
                type: "text",
                text: "A story",
                marks: [{ type: "link", attrs: { href: TARGET } }],
              },
            ],
          },
        ],
      }),
      status: "published",
      createdByType: "user",
      createdById: OWNER_ID,
      publishedAt: new Date(),
    });
  const [row] = await db()
    .insert(issues)
    .values({ postId, requestedByType: "user", requestedById: OWNER_ID, sentAt })
    .returning();
  return (row as typeof issues.$inferSelect).id;
}

const click = (
  path: string,
  headers: Record<string, string> = { "user-agent": READER },
  method = "GET",
) => app.request(`${BASE_URL}${path}`, { method, headers, redirect: "manual" }, testEnv);

async function numbers(issueId: string) {
  const [row] = await db().select().from(emailLinks).where(eq(emailLinks.issueId, issueId));
  return { clicks: row?.clicks, filtered: row?.filteredClicks };
}

beforeEach(async () => {
  await resetDatabase();
  counter = 0;
});

describe("GET /e/c/{issue}/{n}", () => {
  it("counts the click and sends the reader on to the saved address", async () => {
    const id = await addIssue();
    await saveEmailLinks(db(), id, [TARGET]);
    const res = await click(`/e/c/${id}/1`);
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe(TARGET);
    expect(await numbers(id)).toEqual({ clicks: 1, filtered: 0 });
  });

  it("keeps no cookie and no trace of the reader, and is not cached or indexed", async () => {
    const id = await addIssue();
    await saveEmailLinks(db(), id, [TARGET]);
    const res = await click(`/e/c/${id}/1`);
    expect(res.headers.get("set-cookie")).toBeNull();
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("referrer-policy")).toBe("no-referrer");
    expect(res.headers.get("x-robots-tag")).toBe("noindex");
    // The table has only the issue, the number, the address and two totals.
    const columns = await env.DB.prepare("select name from pragma_table_info('email_links')").all<{
      name: string;
    }>();
    expect(columns.results.map((row) => row.name).sort()).toEqual([
      "clicks",
      "filtered_clicks",
      "issue_id",
      "position",
      "url",
    ]);
  });

  it("counts a machine apart, and still sends it on", async () => {
    const id = await addIssue();
    await saveEmailLinks(db(), id, [TARGET]);
    const res = await click(`/e/c/${id}/1`, {
      "user-agent": "Mozilla/5.0 (compatible; Googlebot/2.1)",
    });
    expect(res.status).toBe(302);
    expect(await numbers(id)).toEqual({ clicks: 0, filtered: 1 });
  });

  it("never counts a HEAD check as a reader", async () => {
    const id = await addIssue();
    await saveEmailLinks(db(), id, [TARGET]);
    await click(`/e/c/${id}/1`, { "user-agent": READER }, "HEAD");
    expect(await numbers(id)).toEqual({ clicks: 0, filtered: 1 });
  });

  it("filters a click before the send finished, and one in the first seconds", async () => {
    const going = await addIssue(null);
    const fresh = await addIssue(new Date());
    await saveEmailLinks(db(), going, [TARGET]);
    await saveEmailLinks(db(), fresh, [TARGET]);
    await click(`/e/c/${going}/1`);
    await click(`/e/c/${fresh}/1`);
    expect(await numbers(going)).toEqual({ clicks: 0, filtered: 1 });
    expect(await numbers(fresh)).toEqual({ clicks: 0, filtered: 1 });
  });

  it("answers 404 and counts nothing for an unknown issue, link or badly formed address", async () => {
    const id = await addIssue();
    await saveEmailLinks(db(), id, [TARGET]);
    for (const path of [
      `/e/c/iss_does_not_exist/1`,
      `/e/c/${id}/2`,
      `/e/c/${id}/0`,
      `/e/c/${id}/01`,
      `/e/c/${id}/1e3`,
      `/e/c/${id}/abc`,
      `/e/c/${id}/12345`,
      `/e/c/${"x".repeat(65)}/1`,
    ]) {
      const res = await click(path);
      expect(res.status, path).toBe(404);
      expect(res.headers.get("location")).toBeNull();
    }
    expect(await numbers(id)).toEqual({ clicks: 0, filtered: 0 });
  });

  it("takes the place to go only from its own table, never from the request", async () => {
    const id = await addIssue();
    await saveEmailLinks(db(), id, [TARGET]);
    const res = await click(
      `/e/c/${id}/1?to=https://evil.example.test&url=https://evil.example.test`,
    );
    expect(res.headers.get("location")).toBe(TARGET);
  });

  it("counts every one of many clicks at the same time", async () => {
    const id = await addIssue();
    await saveEmailLinks(db(), id, [TARGET]);
    await Promise.all(Array.from({ length: 12 }, () => click(`/e/c/${id}/1`)));
    expect(await numbers(id)).toEqual({ clicks: 12, filtered: 0 });
  });
});

describe("saveEmailLinks", () => {
  it("saves addresses by position and keeps the counts when it runs again", async () => {
    const id = await addIssue();
    await saveEmailLinks(db(), id, [TARGET, "https://other.example.test/two"]);
    await click(`/e/c/${id}/1`);
    await saveEmailLinks(db(), id, [
      "https://other.example.test/new",
      "https://other.example.test/two",
    ]);
    const rows = await db().select().from(emailLinks).where(eq(emailLinks.issueId, id));
    expect(rows.map((row) => [row.position, row.url, row.clicks]).sort()).toEqual([
      [1, "https://other.example.test/new", 1],
      [2, "https://other.example.test/two", 0],
    ]);
  });

  it("saves more links than one query holds", async () => {
    const id = await addIssue();
    const urls = Array.from({ length: 60 }, (_, index) => `https://other.example.test/${index}`);
    await saveEmailLinks(db(), id, urls);
    const rows = await db().select().from(emailLinks).where(eq(emailLinks.issueId, id));
    expect(rows).toHaveLength(60);
    expect(rows.find((row) => row.position === 60)?.url).toBe("https://other.example.test/59");
  });
});

describe("the send and the list", () => {
  const step = {
    async do(_name: string, a: unknown, b?: unknown) {
      const fn = (typeof a === "function" ? a : b) as () => Promise<unknown>;
      return await fn();
    },
    async sleepUntil() {},
  } as unknown as Parameters<typeof runSendIssue>[2];

  async function sendIt() {
    await saveResendKey(db(), RING, owner, "made-up-resend-key-for-tests");
    await saveEmailSettings(db(), RING, owner, {
      fromAddress: "hello@news.example.test",
      segmentId: "seg_made_up_1",
      postalAddress: "1 Example Road\nTown, 12345",
    });
    await addTopic(db(), RING);
    await db().insert(subscribers).values({
      email: "reader@example.test",
      status: "confirmed",
      requestedAt: new Date(),
      confirmedAt: new Date(),
    });
    const id = await addIssue(null);
    const created: BroadcastInput[] = [];
    const api: ResendBroadcasts = {
      async createBroadcast(input) {
        created.push(input);
        return "bc_made_up_1";
      },
      async sendBroadcast() {},
      async getBroadcastStatus() {
        return "draft";
      },
    };
    let phase: LockPhase = "new";
    const lock = createSendLock({
      async get() {
        return phase;
      },
      async put(_key: string, value: unknown) {
        phase = value as LockPhase;
      },
    }) as LockClient;
    const deps: SendDeps = { lock, broadcasts: () => api, sync: async () => 0 };
    await runSendIssue(testEnv, { issueId: id }, step, deps);
    return { id, created };
  }

  it("saves the links before the email goes out, and the email uses our addresses", async () => {
    const { id, created } = await sendIt();
    const rows = await db().select().from(emailLinks).where(eq(emailLinks.issueId, id));
    expect(rows.map((row) => [row.position, row.url]).sort()).toEqual([
      [1, "https://news.example.test/a-post-1"],
      [2, TARGET],
    ]);
    const html = created[0]?.html ?? "";
    expect(html).toContain(`https://news.example.test/e/c/${id}/2`);
    expect(html).not.toContain("other.example.test");
    expect(html).not.toMatch(/<img/i);
  });

  it("shows the click numbers in the list of issues", async () => {
    const { id } = await sendIt();
    await db()
      .update(issues)
      .set({ sentAt: new Date(Date.now() - 3_600_000) })
      .where(eq(issues.id, id));
    await click(`/e/c/${id}/2`);
    await click(`/e/c/${id}/2`);
    await click(`/e/c/${id}/2`, { "user-agent": "curl/8.4.0" });
    const { items } = await listIssues(db(), owner);
    expect(items.find((entry) => entry.id === id)?.clicks).toEqual({ counted: 2, filtered: 1 });
  });

  it("gives an issue with no links zero clicks", async () => {
    const id = await addIssue();
    const { items } = await listIssues(db(), owner);
    expect(items.find((entry) => entry.id === id)?.clicks).toEqual({ counted: 0, filtered: 0 });
  });
});
