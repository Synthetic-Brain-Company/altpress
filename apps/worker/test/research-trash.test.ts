import { env } from "cloudflare:test";
import type { ModelProvider } from "@altpress/agents";
import { createAuth } from "@altpress/auth";
import {
  createAgentKey,
  listResearchTrash,
  purgeResearchTrash,
  restoreResearchPack,
  TRASH_DAYS,
} from "@altpress/core";
import { activityEntries, createDb, eq, researchPacks, user } from "@altpress/db";
import { createTestOutbox } from "@altpress/email";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { runClock } from "../src/clock";
import { resetDatabase } from "./migrate";

const BASE_URL = "http://localhost:8787";
const AUTH_SECRET = "made-up-test-secret-that-is-long-enough-123456";
const MASTER_KEY = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
const testEnv = { ...env, SITE_URL: BASE_URL, BETTER_AUTH_SECRET: AUTH_SECRET, MASTER_KEY };
const db = () => createDb(env.DB);
const EXA_KEY = "made-up-exa-key-for-tests-1234";
const MODEL = "@cf/openai/gpt-oss-20b";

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

function app() {
  return createApp({
    research: {
      search: () => ({
        search: async () => ({
          hits: [{ url: "https://example.com/1", title: "One", publishedDate: "", text: "Page." }],
          costMicros: 7000,
        }),
      }),
      model: (): ModelProvider => ({
        model: MODEL,
        async generate() {
          return {
            text: JSON.stringify({
              summary: "S.",
              facts: [{ text: "A fact.", sources: [1] }],
              unconfirmed: [],
            }),
            tokensIn: 10,
            tokensOut: 10,
          };
        },
      }),
    },
  });
}

function call(
  method: "GET" | "POST" | "PUT" | "DELETE",
  init: { cookie?: string; bearer?: string; body?: unknown; path?: string; base?: string } = {},
) {
  const headers: Record<string, string> = {};
  if (init.cookie) headers.cookie = init.cookie;
  if (init.bearer) headers.authorization = `Bearer ${init.bearer}`;
  if (init.body !== undefined) headers["content-type"] = "application/json";
  return app().request(
    `${BASE_URL}/api/v1/${init.base ?? "research"}${init.path ?? ""}`,
    {
      method,
      headers,
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    },
    testEnv,
  );
}

const DAY = 86_400_000;
let ownerCookie: string;
let editorCookie: string;
let authorCookie: string;
beforeEach(async () => {
  await resetDatabase();
  ownerCookie = await signIn("owner@example.com", "owner");
  editorCookie = await signIn("editor@example.com", "editor");
  authorCookie = await signIn("author@example.com", "author");
  const saved = await call("PUT", {
    base: "agents",
    path: "/search-key",
    cookie: ownerCookie,
    body: { apiKey: EXA_KEY },
  });
  expect(saved.status).toBe(200);
});

const owner = { type: "user", id: "usr_00000000000000000000000a", role: "owner" } as const;

async function make(question: string) {
  const res = await call("POST", { cookie: ownerCookie, body: { question } });
  expect(res.status).toBe(201);
  return ((await res.json()) as { pack: { id: string } }).pack.id;
}

const trash = async (cookie = ownerCookie, query = "") =>
  (await (await call("GET", { cookie, path: `/trash${query}` })).json()) as {
    items: {
      id: string;
      question: string;
      summary: string;
      createdAt: string;
      deletedAt: string;
      purgeAt: string;
    }[];
    nextCursor: string | null;
  };

const remove = (id: string, cookie = ownerCookie) => call("DELETE", { cookie, path: `/${id}` });

async function agoDays(id: string, days: number) {
  await db()
    .update(researchPacks)
    .set({ deletedAt: new Date(Date.now() - days * DAY) })
    .where(eq(researchPacks.id, id));
}

describe("the trash for research packs", () => {
  it("keeps a deleted pack for 30 days, hidden from the list, and shows when it goes for good", async () => {
    const id = await make("A question about fees");
    const other = await make("Another question");
    expect((await remove(id)).status).toBe(204);
    // The row stays, with the time it was deleted.
    const [row] = await db().select().from(researchPacks).where(eq(researchPacks.id, id));
    expect(row?.deletedAt).toBeInstanceOf(Date);
    // Hidden from the list and from a read.
    expect((await call("GET", { cookie: ownerCookie, path: `/${id}` })).status).toBe(404);
    const list = (await (await call("GET", { cookie: ownerCookie })).json()) as {
      items: { id: string }[];
    };
    expect(list.items.map((item) => item.id)).toEqual([other]);
    // In the trash, with the question, and the day it goes for good: 30 days after the delete.
    const { items } = await trash();
    expect(items.map((item) => item.id)).toEqual([id]);
    expect(items[0]).toMatchObject({ question: "A question about fees", summary: "S." });
    const deleted = Date.parse(items[0]?.deletedAt ?? "");
    expect(Date.parse(items[0]?.purgeAt ?? "")).toBe(deleted + TRASH_DAYS * DAY);
    expect(TRASH_DAYS).toBe(30);
  });

  it("restores a pack to the list with its first date, and the trash is empty again", async () => {
    const id = await make("A question");
    const first = (
      (await (await call("GET", { cookie: ownerCookie, path: `/${id}` })).json()) as {
        pack: { createdAt: string };
      }
    ).pack.createdAt;
    await remove(id);
    const res = await call("POST", { cookie: ownerCookie, path: `/${id}/restore`, body: {} });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ restored: true });
    const back = (await (await call("GET", { cookie: ownerCookie, path: `/${id}` })).json()) as {
      pack: { createdAt: string };
    };
    expect(back.pack.createdAt).toBe(first);
    expect((await trash()).items).toEqual([]);
    const [row] = await db().select().from(researchPacks).where(eq(researchPacks.id, id));
    expect(row?.deletedAt).toBeNull();
  });

  it("answers 404 when a pack to restore is not in the trash, also on a second restore", async () => {
    const id = await make("A question");
    const restore = (pack: string) =>
      call("POST", { cookie: ownerCookie, path: `/${pack}/restore`, body: {} });
    expect((await restore(id)).status).toBe(404);
    expect((await restore("rpk_doesNotExist")).status).toBe(404);
    await remove(id);
    expect((await restore(id)).status).toBe(200);
    expect((await restore(id)).status).toBe(404);
  });

  it("lists the trash newest deletion first, a page at a time", async () => {
    const ids = [await make("One"), await make("Two"), await make("Three")];
    for (const [index, id] of ids.entries()) await agoDays(id, 10 - index);
    const page = await trash(ownerCookie, "?limit=2");
    expect(page.items.map((item) => item.question)).toEqual(["Three", "Two"]);
    expect(page.nextCursor).not.toBeNull();
    const next = await trash(ownerCookie, `?limit=2&cursor=${page.nextCursor}`);
    expect(next.items.map((item) => item.question)).toEqual(["One"]);
    expect(next.nextCursor).toBeNull();
  });

  it("does not list packs that are not in the trash, and does not count them as a next page", async () => {
    const gone = await make("Deleted");
    await make("Live one");
    await make("Live two");
    await make("Live three");
    await remove(gone);
    const page = await trash(ownerCookie, "?limit=2");
    expect(page.items.map((item) => item.id)).toEqual([gone]);
    expect(page.nextCursor).toBeNull();
  });

  it("takes only a person: an editor can, an author, no sign-in and a key cannot", async () => {
    const id = await make("A question");
    await remove(id);
    const key = await createAgentKey(
      db(),
      { type: "user", id: "usr_o", role: "owner" },
      { name: "A key", scopes: ["posts:read", "drafts:write"] },
    );
    const restore = (init: { cookie?: string; bearer?: string }) =>
      call("POST", { ...init, path: `/${id}/restore`, body: {} });
    expect((await call("GET", { cookie: authorCookie, path: "/trash" })).status).toBe(403);
    expect((await call("GET", { path: "/trash" })).status).toBe(401);
    expect((await call("GET", { bearer: key.secret, path: "/trash" })).status).toBe(401);
    expect((await restore({ cookie: authorCookie })).status).toBe(403);
    expect((await restore({})).status).toBe(401);
    expect((await restore({ bearer: key.secret })).status).toBe(401);
    expect((await trash(editorCookie)).items).toHaveLength(1);
    expect((await restore({ cookie: editorCookie })).status).toBe(200);
  });

  it("refuses a key and the system in the service layer too", async () => {
    const id = await make("A question");
    await remove(id);
    const key = { type: "agent_key", id: "key_x", scopes: ["posts:read"] } as const;
    await expect(restoreResearchPack(db(), key, id)).rejects.toMatchObject({
      code: "not_allowed",
    });
    await expect(restoreResearchPack(db(), { type: "system" }, id)).rejects.toMatchObject({
      code: "not_allowed",
    });
    await expect(listResearchTrash(db(), key)).rejects.toMatchObject({ code: "not_allowed" });
    expect(await trash()).toMatchObject({ items: [{ id }] });
  });

  it("is not read by the Newsletter writing agent while the pack is in the trash", async () => {
    const id = await make("A question");
    const post = await call("POST", {
      base: "posts",
      cookie: ownerCookie,
      body: {
        title: "A post",
        content: {
          type: "doc",
          content: [{ type: "paragraph", content: [{ type: "text", text: "x" }] }],
        },
      },
    });
    const postId = ((await post.json()) as { id: string }).id;
    await remove(id);
    const res = await call("POST", {
      base: "newsletter-drafts",
      cookie: ownerCookie,
      body: { postIds: [postId], researchPackId: id },
    });
    expect(res.status).toBe(404);
  });

  it("writes the delete and the restore to the activity log with the ID and not the question", async () => {
    const id = await make("A private question about money");
    await remove(id);
    await call("POST", { cookie: ownerCookie, path: `/${id}/restore`, body: {} });
    const rows = await db().select().from(activityEntries);
    for (const action of ["research.pack_deleted", "research.pack_restored"]) {
      const entry = rows.find((row) => row.action === action);
      expect(JSON.parse(entry?.details ?? "{}"), action).toMatchObject({ packId: id });
    }
    expect(JSON.stringify(rows)).not.toContain("private question");
  });

  it("is removed for good by the clock after 30 days, and not before", async () => {
    const old = await make("Old question");
    const recent = await make("Recent question");
    const kept = await make("Kept question");
    await remove(old);
    await remove(recent);
    await agoDays(old, 31);
    await agoDays(recent, 29);
    expect(await purgeResearchTrash(db())).toBe(1);
    const left = await db().select().from(researchPacks);
    expect(left.map((row) => row.id).sort()).toEqual([recent, kept].sort());
    // Safe to run twice.
    expect(await purgeResearchTrash(db())).toBe(0);
    const entry = (await db().select().from(activityEntries)).find(
      (row) => row.action === "research.pack_purged",
    );
    expect(JSON.parse(entry?.details ?? "{}")).toMatchObject({ packId: old });
    expect(entry?.actorType).toBe("system");
  });

  it("never removes a pack that is not in the trash, however old", async () => {
    const id = await make("An old pack");
    await db()
      .update(researchPacks)
      .set({ createdAt: new Date(Date.now() - 400 * DAY) })
      .where(eq(researchPacks.id, id));
    expect(await purgeResearchTrash(db(), new Date(Date.now() + 400 * DAY))).toBe(0);
    expect(await db().select().from(researchPacks)).toHaveLength(1);
  });

  it("is purged by the 5-minute clock", async () => {
    const id = await make("A question");
    await remove(id);
    await agoDays(id, 31);
    await runClock(db(), new Date());
    expect(await db().select().from(researchPacks)).toHaveLength(0);
  });

  it("keeps a restore that came a moment before the clock", async () => {
    const id = await make("A question");
    await remove(id);
    await agoDays(id, 31);
    await restoreResearchPack(db(), owner, id);
    expect(await purgeResearchTrash(db())).toBe(0);
    expect(await db().select().from(researchPacks)).toHaveLength(1);
  });

  it("gives back the first pack for a retry with the same key, even if it was deleted", async () => {
    const keyed = (cookie: string) =>
      app().request(
        `${BASE_URL}/api/v1/research`,
        {
          method: "POST",
          headers: { cookie, "content-type": "application/json", "idempotency-key": "key-1" },
          body: JSON.stringify({ question: "A question" }),
        },
        testEnv,
      );
    const one = await keyed(ownerCookie);
    expect(one.status).toBe(201);
    const keyedId = ((await one.json()) as { pack: { id: string } }).pack.id;
    await remove(keyedId);
    const again = await keyed(ownerCookie);
    expect(again.status).toBe(200);
    expect(((await again.json()) as { pack: { id: string } }).pack.id).toBe(keyedId);
  });
});
