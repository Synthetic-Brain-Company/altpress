import { env } from "cloudflare:test";
import type { ModelProvider } from "@altpress/agents";
import { createAuth } from "@altpress/auth";
import { createAgentKey, deleteResearchPackForGood } from "@altpress/core";
import { activityEntries, createDb, researchPacks, user } from "@altpress/db";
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

const purge = (id: string, cookie?: string, bearer?: string) =>
  call("POST", { cookie, bearer, body: {}, path: `/${id}/purge` });

describe("POST /api/v1/research/{id}/purge", () => {
  it("deletes one pack in the trash for good, and leaves the others", async () => {
    const one = await make("First question");
    const two = await make("Second question");
    const live = await make("Live question");
    await remove(one);
    await remove(two);
    const res = await purge(one, ownerCookie);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ removed: true });
    const ids = (await db().select({ id: researchPacks.id }).from(researchPacks)).map((r) => r.id);
    expect(ids.sort()).toEqual([two, live].sort());
    expect((await trash()).items.map((item) => item.id)).toEqual([two]);
  });

  it("never removes a pack that is not in the trash", async () => {
    const live = await make("Live question");
    const res = await purge(live, ownerCookie);
    expect(res.status).toBe(404);
    expect((await call("GET", { cookie: ownerCookie, path: `/${live}` })).status).toBe(200);
  });

  it("answers 404 for a pack that is gone, so a second press is safe", async () => {
    const id = await make("A question");
    await remove(id);
    expect((await purge(id, ownerCookie)).status).toBe(200);
    expect((await purge(id, ownerCookie)).status).toBe(404);
    expect((await purge("rpk_doesnotexist0000000000000", ownerCookie)).status).toBe(404);
  });

  it("writes an entry with the person who did it", async () => {
    const id = await make("A question");
    await remove(id);
    await purge(id, editorCookie);
    const entries = (await db().select().from(activityEntries)).filter(
      (entry) => entry.action === "research.pack_removed",
    );
    expect(entries).toHaveLength(1);
    expect(entries[0]?.actorType).toBe("user");
    expect(JSON.parse(entries[0]?.details ?? "{}")).toEqual({ packId: id });
  });

  it("lets an editor do it, and turns an author, a key and a visitor away", async () => {
    const id = await make("A question");
    await remove(id);
    const key = await createAgentKey(
      db(),
      { type: "user", id: "usr_o", role: "owner" },
      { name: "A key", scopes: ["posts:read", "drafts:write"] },
    );
    expect((await purge(id, authorCookie)).status).toBe(403);
    expect((await purge(id)).status).toBe(401);
    expect((await purge(id, undefined, key.secret)).status).toBe(401);
    expect((await trash()).items).toHaveLength(1);
    expect((await purge(id, editorCookie)).status).toBe(200);
    expect((await trash()).items).toEqual([]);
  });
});

describe("deleteResearchPackForGood in core", () => {
  it("refuses a key and the system, and works for a person", async () => {
    const id = await make("A question");
    await remove(id);
    await expect(
      deleteResearchPackForGood(
        db(),
        { type: "agent_key", id: "key_1", scopes: ["posts:read"] },
        id,
      ),
    ).rejects.toMatchObject({ code: "not_allowed" });
    await expect(deleteResearchPackForGood(db(), { type: "system" }, id)).rejects.toMatchObject({
      code: "not_allowed",
    });
    await deleteResearchPackForGood(db(), owner, id);
    await expect(deleteResearchPackForGood(db(), owner, id)).rejects.toMatchObject({
      code: "not_found",
    });
  });
});
