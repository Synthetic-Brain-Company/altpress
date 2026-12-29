import { env } from "cloudflare:test";
import type { ModelProvider } from "@altpress/agents";
import { createAuth } from "@altpress/auth";
import { createAgentKey, emptyResearchTrash } from "@altpress/core";
import { activityEntries, createDb, eq, researchPacks, user } from "@altpress/db";
import { createTestOutbox } from "@altpress/email";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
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

const empty = (cookie?: string, bearer?: string) =>
  call("POST", { cookie, bearer, body: {}, path: "/trash/empty" });

describe("POST /api/v1/research/trash/empty", () => {
  it("removes every pack in the trash at once, and says how many", async () => {
    const one = await make("First question");
    const two = await make("Second question");
    await remove(one);
    await remove(two);
    const res = await empty(ownerCookie);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ removed: 2, more: false });
    expect((await trash()).items).toEqual([]);
    expect(await db().select().from(researchPacks)).toEqual([]);
  });

  it("keeps a pack that is not deleted", async () => {
    const gone = await make("Gone question");
    const kept = await make("Kept question");
    await remove(gone);
    expect(await (await empty(ownerCookie)).json()).toEqual({ removed: 1, more: false });
    const rows = await db().select({ id: researchPacks.id }).from(researchPacks);
    expect(rows.map((row) => row.id)).toEqual([kept]);
  });

  it("does not need the 30 days: a pack deleted a minute ago goes too", async () => {
    const id = await make("A question");
    await remove(id);
    await agoDays(id, 0);
    expect(await (await empty(ownerCookie)).json()).toEqual({ removed: 1, more: false });
    expect((await call("GET", { cookie: ownerCookie, path: `/${id}` })).status).toBe(404);
  });

  it("answers 0 when the trash is empty, and a second press is safe", async () => {
    const id = await make("A question");
    await remove(id);
    expect(await (await empty(ownerCookie)).json()).toEqual({ removed: 1, more: false });
    expect(await (await empty(ownerCookie)).json()).toEqual({ removed: 0, more: false });
  });

  it("writes one entry for each pack removed, with the person who did it", async () => {
    const one = await make("First question");
    const two = await make("Second question");
    await remove(one);
    await remove(two);
    await empty(editorCookie);
    const entries = (await db().select().from(activityEntries)).filter(
      (entry) => entry.action === "research.pack_emptied",
    );
    expect(entries).toHaveLength(2);
    const ids = entries.map(
      (entry) => (JSON.parse(entry.details ?? "{}") as { packId: string }).packId,
    );
    expect(ids.sort()).toEqual([one, two].sort());
    for (const entry of entries) expect(entry.actorType).toBe("user");
  });

  it("lets an editor do it, and turns an author, a key and a visitor away", async () => {
    const id = await make("A question");
    await remove(id);
    const key = await createAgentKey(
      db(),
      { type: "user", id: "usr_o", role: "owner" },
      { name: "A key", scopes: ["posts:read", "drafts:write"] },
    );
    expect((await empty(authorCookie)).status).toBe(403);
    expect((await empty()).status).toBe(401);
    expect((await empty(undefined, key.secret)).status).toBe(401);
    expect((await trash()).items).toHaveLength(1);
    expect((await empty(editorCookie)).status).toBe(200);
    expect((await trash()).items).toEqual([]);
  });

  it("stops at 100 and says there is more, then a second press finishes", async () => {
    const now = new Date();
    const rows = Array.from({ length: 102 }, (_, index) => ({
      id: `rpk_${String(index).padStart(24, "0")}`,
      question: `Question ${index}`,
      deletedAt: new Date(now.getTime() - index * 1000),
    }));
    const [probe] = await db().select().from(researchPacks).limit(1);
    expect(probe).toBeUndefined();
    // Copy the columns of one real pack, so the made-up rows are valid.
    const id = await make("A model pack");
    const [model] = await db().select().from(researchPacks).where(eq(researchPacks.id, id));
    await db().delete(researchPacks);
    for (let at = 0; at < rows.length; at += 5) {
      await db()
        .insert(researchPacks)
        .values(rows.slice(at, at + 5).map((row) => ({ ...(model as object), ...row }) as never));
    }
    expect(await (await empty(ownerCookie)).json()).toEqual({ removed: 100, more: true });
    expect(await (await empty(ownerCookie)).json()).toEqual({ removed: 2, more: false });
  });
});

describe("emptyResearchTrash in core", () => {
  it("refuses a key and the system, and works for a person", async () => {
    const id = await make("A question");
    await remove(id);
    await expect(
      emptyResearchTrash(db(), { type: "agent_key", id: "key_1", scopes: ["posts:read"] }),
    ).rejects.toMatchObject({ code: "not_allowed" });
    await expect(emptyResearchTrash(db(), { type: "system" })).rejects.toMatchObject({
      code: "not_allowed",
    });
    expect(await emptyResearchTrash(db(), owner)).toEqual({ removed: 1, more: false });
  });
});
