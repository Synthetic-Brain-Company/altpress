import { env } from "cloudflare:test";
import type { ModelProvider } from "@altpress/agents";
import { createAuth } from "@altpress/auth";
import { createAgentKey, deleteResearchPack } from "@altpress/core";
import { activityEntries, createDb, isNull, researchPacks, user } from "@altpress/db";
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

/** The packs that are not in the trash. A deleted pack stays as a row for 30 days (D-122). */
const live = () => db().select().from(researchPacks).where(isNull(researchPacks.deletedAt));

async function make(question: string) {
  const res = await call("POST", { cookie: ownerCookie, body: { question } });
  expect(res.status).toBe(201);
  return ((await res.json()) as { pack: { id: string } }).pack.id;
}

describe("DELETE /api/v1/research/{id}", () => {
  it("deletes one pack, hides it, and leaves the others", async () => {
    const first = await make("First question");
    const second = await make("Second question");
    const res = await call("DELETE", { cookie: ownerCookie, path: `/${first}` });
    expect(res.status).toBe(204);
    expect((await call("GET", { cookie: ownerCookie, path: `/${first}` })).status).toBe(404);
    const list = (await (await call("GET", { cookie: ownerCookie })).json()) as {
      items: { id: string }[];
    };
    expect(list.items.map((item) => item.id)).toEqual([second]);
    expect(await live()).toHaveLength(1);
  });

  it("lets an editor delete, and refuses an author, no sign-in and an agent key", async () => {
    const id = await make("A question");
    const key = await createAgentKey(
      db(),
      { type: "user", id: "usr_o", role: "owner" },
      { name: "A key", scopes: ["posts:read", "drafts:write"] },
    );
    expect((await call("DELETE", { cookie: authorCookie, path: `/${id}` })).status).toBe(403);
    expect((await call("DELETE", { path: `/${id}` })).status).toBe(401);
    expect((await call("DELETE", { bearer: key.secret, path: `/${id}` })).status).toBe(401);
    expect(await live()).toHaveLength(1);
    expect((await call("DELETE", { cookie: editorCookie, path: `/${id}` })).status).toBe(204);
    expect(await live()).toHaveLength(0);
  });

  it("answers 404 for a pack that is not there, also on a second delete", async () => {
    const id = await make("A question");
    expect((await call("DELETE", { cookie: ownerCookie, path: "/rpk_doesNotExist" })).status).toBe(
      404,
    );
    expect((await call("DELETE", { cookie: ownerCookie, path: `/${id}` })).status).toBe(204);
    expect((await call("DELETE", { cookie: ownerCookie, path: `/${id}` })).status).toBe(404);
  });

  it("writes the delete to the activity log with the ID and not the question", async () => {
    const id = await make("A private question about money");
    await call("DELETE", { cookie: ownerCookie, path: `/${id}` });
    const rows = await db().select().from(activityEntries);
    const entry = rows.find((row) => row.action === "research.pack_deleted");
    expect(entry).toBeDefined();
    expect(JSON.stringify(entry)).toContain(id);
    expect(JSON.stringify(rows)).not.toContain("private question");
  });

  it("refuses a key or the system in the service layer too", async () => {
    const id = await make("A question");
    await expect(
      deleteResearchPack(db(), { type: "agent_key", id: "key_x", scopes: ["posts:read"] }, id),
    ).rejects.toMatchObject({ code: "not_allowed" });
    await expect(deleteResearchPack(db(), { type: "system" }, id)).rejects.toMatchObject({
      code: "not_allowed",
    });
    expect(await db().select().from(researchPacks)).toHaveLength(1);
  });

  it("deletes nothing for an ID that is not a pack ID", async () => {
    await make("A question");
    await call("DELETE", { cookie: ownerCookie, path: "/%25" });
    expect(await db().select().from(researchPacks)).toHaveLength(1);
  });
});
