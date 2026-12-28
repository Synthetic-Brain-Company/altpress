import { env } from "cloudflare:test";
import {
  type ModelInput,
  type ModelProvider,
  SearchError,
  type SearchProvider,
} from "@altpress/agents";
import { createAuth } from "@altpress/auth";
import { createAgentKey } from "@altpress/core";
import { agentRuns, createDb, researchPacks, secrets, user } from "@altpress/db";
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

let searchBehaviour: () => Promise<
  ReturnType<SearchProvider["search"]> extends Promise<infer R> ? R : never
>;
let modelText: string;
let keysSeen: string[];
let modelCalls: ModelInput[];

function app() {
  return createApp({
    research: {
      search: (apiKey) => {
        keysSeen.push(apiKey);
        return { search: () => searchBehaviour() };
      },
      model: (): ModelProvider => ({
        model: MODEL,
        async generate(input) {
          modelCalls.push(input);
          return { text: modelText, tokensIn: 1000, tokensOut: 500 };
        },
      }),
    },
  });
}

function call(
  base: "research" | "agents",
  method: "GET" | "POST" | "PUT" | "DELETE",
  init: {
    cookie?: string;
    bearer?: string;
    body?: unknown;
    path?: string;
    headers?: Record<string, string>;
  } = {},
) {
  const headers: Record<string, string> = { ...init.headers };
  if (init.cookie) headers.cookie = init.cookie;
  if (init.bearer) headers.authorization = `Bearer ${init.bearer}`;
  if (init.body !== undefined) headers["content-type"] = "application/json";
  return app().request(
    `${BASE_URL}/api/v1/${base}${init.path ?? ""}`,
    {
      method,
      headers,
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    },
    testEnv,
  );
}
const research = (method: "GET" | "POST", init = {}) => call("research", method, init);

const goodAnswer = JSON.stringify({
  summary: "The fee is small.",
  facts: [{ text: "The fee is 0.3 percent.", sources: [1] }],
  unconfirmed: [],
});

let ownerCookie: string;
let editorCookie: string;
let authorCookie: string;
beforeEach(async () => {
  await resetDatabase();
  keysSeen = [];
  modelCalls = [];
  modelText = goodAnswer;
  searchBehaviour = async () => ({
    hits: [
      {
        url: "https://example.com/1",
        title: "One",
        publishedDate: "2026-12-01",
        text: "Page one.",
      },
    ],
    costMicros: 7000,
  });
  ownerCookie = await signIn("owner@example.com", "owner");
  editorCookie = await signIn("editor@example.com", "editor");
  authorCookie = await signIn("author@example.com", "author");
});

async function saveKey() {
  const res = await call("agents", "PUT", {
    cookie: ownerCookie,
    path: "/search-key",
    body: { apiKey: EXA_KEY },
  });
  expect(res.status).toBe(200);
}

describe("the Exa key at /api/v1/agents/search-key", () => {
  it("starts with no key saved", async () => {
    const res = await call("agents", "GET", { cookie: ownerCookie, path: "/search-key" });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ saved: false, lastFour: "" });
  });

  it("saves the key encrypted, and shows only its last 4 characters", async () => {
    const put = await call("agents", "PUT", {
      cookie: ownerCookie,
      path: "/search-key",
      body: { apiKey: `  ${EXA_KEY}  ` },
    });
    expect(put.status).toBe(200);
    expect(await put.json()).toEqual({ saved: true, lastFour: EXA_KEY.slice(-4) });
    const text = JSON.stringify(
      await (await call("agents", "GET", { cookie: ownerCookie, path: "/search-key" })).json(),
    );
    expect(text).not.toContain(EXA_KEY);
    const rows = await db().select().from(secrets);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.name).toBe("exa.apiKey");
    expect(JSON.stringify(rows)).not.toContain(EXA_KEY);
  });

  it("refuses a key that does not look like one, and an empty body", async () => {
    for (const apiKey of ["short", "has spaces in it 12345", "x".repeat(300)]) {
      const res = await call("agents", "PUT", {
        cookie: ownerCookie,
        path: "/search-key",
        body: { apiKey },
      });
      expect(res.status, apiKey).toBe(400);
      expect(((await res.json()) as { error: { field: string } }).error.field).toBe("apiKey");
    }
    const none = await call("agents", "PUT", {
      cookie: ownerCookie,
      path: "/search-key",
      body: {},
    });
    expect(none.status).toBe(400);
    expect(await db().select().from(secrets)).toHaveLength(0);
  });

  it("removes the key", async () => {
    await saveKey();
    const del = await call("agents", "DELETE", { cookie: ownerCookie, path: "/search-key" });
    expect(del.status).toBe(204);
    expect(await db().select().from(secrets)).toHaveLength(0);
    const status = await call("agents", "GET", { cookie: ownerCookie, path: "/search-key" });
    expect(await status.json()).toEqual({ saved: false, lastFour: "" });
  });

  it("is for the owner only: an editor, an author, no sign-in and a key are all refused", async () => {
    const key = await createAgentKey(
      db(),
      { type: "user", id: "usr_o", role: "owner" },
      {
        name: "A key",
        scopes: ["posts:read"],
      },
    );
    const secret = key.secret;
    for (const method of ["GET", "PUT", "DELETE"] as const) {
      const body = method === "PUT" ? { apiKey: EXA_KEY } : undefined;
      const path = "/search-key";
      expect((await call("agents", method, { cookie: editorCookie, path, body })).status).toBe(403);
      expect((await call("agents", method, { cookie: authorCookie, path, body })).status).toBe(403);
      expect((await call("agents", method, { path, body })).status).toBe(401);
      expect((await call("agents", method, { bearer: secret, path, body })).status).toBe(401);
    }
    expect(await db().select().from(secrets)).toHaveLength(0);
  });
});

describe("POST /api/v1/research", () => {
  it("makes a pack, uses the saved key for the search only, and says what it cost", async () => {
    await saveKey();
    const res = await research("POST", {
      cookie: ownerCookie,
      body: { question: "What is the fee?" },
    });
    expect(res.status).toBe(201);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = (await res.json()) as { pack: Record<string, unknown> };
    expect(body.pack).toMatchObject({
      question: "What is the fee?",
      summary: "The fee is small.",
      facts: [{ text: "The fee is 0.3 percent.", sources: [1] }],
      unconfirmed: [],
      sources: [{ n: 1, url: "https://example.com/1", title: "One", publishedDate: "2026-12-01" }],
    });
    expect(typeof body.pack.id).toBe("string");
    expect(keysSeen).toEqual([EXA_KEY]);
    // The model never sees the key.
    expect(JSON.stringify(modelCalls)).not.toContain(EXA_KEY);
    expect(JSON.stringify(body)).not.toContain(EXA_KEY);
    const [run] = await db().select().from(agentRuns);
    expect(run?.costMicros).toBe(7000 + 200 + 150);
  });

  it("lets an editor ask, and refuses an author, no sign-in and an agent key", async () => {
    await saveKey();
    const key = await createAgentKey(
      db(),
      { type: "user", id: "usr_o", role: "owner" },
      {
        name: "A key",
        scopes: ["posts:read", "drafts:write"],
      },
    );
    const secret = key.secret;
    const body = { question: "What is the fee?" };
    expect((await research("POST", { cookie: editorCookie, body })).status).toBe(201);
    expect((await research("POST", { cookie: authorCookie, body })).status).toBe(403);
    expect((await research("POST", { body })).status).toBe(401);
    expect((await research("POST", { bearer: secret, body })).status).toBe(401);
    expect((await research("GET", { bearer: secret })).status).toBe(401);
    expect(await db().select().from(agentRuns)).toHaveLength(1);
  });

  it("says to save a key first, and does not start a run", async () => {
    const res = await research("POST", {
      cookie: ownerCookie,
      body: { question: "What is the fee?" },
    });
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({
      error: {
        code: "search_key_missing",
        message: "Save your Exa key in Agents before you use the Research agent.",
        field: null,
      },
    });
    expect(await db().select().from(agentRuns)).toHaveLength(0);
  });

  it("refuses a bad body and a bad question with the field named", async () => {
    await saveKey();
    for (const body of [undefined, {}, { question: 5 }, { question: "ok", extra: 1 }]) {
      const res = await research("POST", { cookie: ownerCookie, body: body ?? "x" });
      expect(res.status).toBe(400);
    }
    const short = await research("POST", { cookie: ownerCookie, body: { question: "  a " } });
    expect(short.status).toBe(400);
    expect(((await short.json()) as { error: { field: string } }).error.field).toBe("question");
    expect(await db().select().from(agentRuns)).toHaveLength(0);
  });

  it("answers 409 when the agent is paused or its budget is used", async () => {
    await saveKey();
    const set = (body: unknown) =>
      app().request(
        `${BASE_URL}/api/v1/agents`,
        {
          method: "PATCH",
          headers: { cookie: ownerCookie, "content-type": "application/json" },
          body: JSON.stringify(body),
        },
        testEnv,
      );
    await set({ agents: { research: { paused: true } } });
    const paused = await research("POST", {
      cookie: ownerCookie,
      body: { question: "What is the fee?" },
    });
    expect(paused.status).toBe(409);
    expect(((await paused.json()) as { error: { code: string } }).error.code).toBe("agent_paused");
    await set({ agents: { research: { paused: false, monthlyCapCents: 0 } } });
    const spent = await research("POST", {
      cookie: ownerCookie,
      body: { question: "What is the fee?" },
    });
    expect(spent.status).toBe(409);
    expect(((await spent.json()) as { error: { code: string } }).error.code).toBe(
      "agent_budget_reached",
    );
    expect(keysSeen).toEqual([EXA_KEY, EXA_KEY]);
    expect(modelCalls).toHaveLength(0);
  });

  it("names each failure in plain words", async () => {
    await saveKey();
    const cases: [() => void, number, string][] = [
      [
        () =>
          (searchBehaviour = async () => {
            throw new SearchError("search_refused");
          }),
        502,
        "search_refused",
      ],
      [
        () =>
          (searchBehaviour = async () => {
            throw new SearchError("search_no_credit");
          }),
        502,
        "search_no_credit",
      ],
      [
        () =>
          (searchBehaviour = async () => {
            throw new SearchError("search_rate_limited");
          }),
        429,
        "search_rate_limited",
      ],
      [
        () =>
          (searchBehaviour = async () => {
            throw new SearchError("search_failed");
          }),
        502,
        "search_failed",
      ],
      [() => (searchBehaviour = async () => ({ hits: [], costMicros: 7000 })), 422, "no_sources"],
    ];
    for (const [setUp, status, code] of cases) {
      setUp();
      const res = await research("POST", {
        cookie: ownerCookie,
        body: { question: "What is the fee?" },
      });
      expect(res.status, code).toBe(status);
      const error = ((await res.json()) as { error: { code: string; message: string } }).error;
      expect(error.code).toBe(code);
      expect(error.message.length).toBeGreaterThan(10);
      expect(error.message).not.toContain(EXA_KEY);
    }
    searchBehaviour = async () => ({
      hits: [{ url: "https://example.com/1", title: "One", publishedDate: "", text: "Page." }],
      costMicros: 7000,
    });
    modelText = "I cannot help.";
    const bad = await research("POST", {
      cookie: ownerCookie,
      body: { question: "What is the fee?" },
    });
    expect(bad.status).toBe(502);
    expect(((await bad.json()) as { error: { code: string } }).error.code).toBe("model_bad_reply");
  });

  it("gives the first pack back, with 200, for the same Idempotency-Key", async () => {
    await saveKey();
    const init = {
      cookie: ownerCookie,
      body: { question: "What is the fee?" },
      headers: { "idempotency-key": "retry-1" },
    };
    const first = await research("POST", init);
    const second = await research("POST", init);
    expect(first.status).toBe(201);
    expect(second.status).toBe(200);
    expect(((await second.json()) as { pack: { id: string } }).pack.id).toBe(
      ((await first.json()) as { pack: { id: string } }).pack.id,
    );
    expect(await db().select().from(agentRuns)).toHaveLength(1);
    expect(modelCalls).toHaveLength(1);
  });
});

describe("reading packs", () => {
  async function make(question: string) {
    const res = await research("POST", { cookie: ownerCookie, body: { question } });
    return ((await res.json()) as { pack: { id: string } }).pack.id;
  }

  it("lists packs newest first, a page at a time, and shows one pack in full", async () => {
    await saveKey();
    const ids = [
      await make("First question"),
      await make("Second question"),
      await make("Third question"),
    ];
    const page1 = (await (
      await research("GET", { cookie: editorCookie, path: "?limit=2" })
    ).json()) as {
      items: { id: string; question: string; summary: string }[];
      nextCursor: string | null;
    };
    expect(page1.items.map((item) => item.id)).toEqual([ids[2], ids[1]]);
    expect(page1.items[0]).toMatchObject({
      question: "Third question",
      summary: "The fee is small.",
    });
    expect(Object.keys(page1.items[0] ?? {}).sort()).toEqual([
      "createdAt",
      "id",
      "question",
      "summary",
    ]);
    expect(page1.nextCursor).not.toBeNull();
    const page2 = (await (
      await research("GET", { cookie: editorCookie, path: `?limit=2&cursor=${page1.nextCursor}` })
    ).json()) as { items: { id: string }[]; nextCursor: string | null };
    expect(page2.items.map((item) => item.id)).toEqual([ids[0]]);
    expect(page2.nextCursor).toBeNull();

    const one = await research("GET", { cookie: editorCookie, path: `/${ids[0]}` });
    expect(one.status).toBe(200);
    expect(
      ((await one.json()) as { pack: { question: string; sources: unknown[] } }).pack,
    ).toMatchObject({
      question: "First question",
      sources: [{ n: 1 }],
    });
  });

  it("answers 404 for a pack that is not there, 400 for a bad cursor, and refuses an author", async () => {
    expect((await research("GET", { cookie: ownerCookie, path: "/rpk_doesNotExist" })).status).toBe(
      404,
    );
    const bad = await research("GET", { cookie: ownerCookie, path: "?cursor=nonsense" });
    expect(bad.status).toBe(400);
    expect(((await bad.json()) as { error: { field: string } }).error.field).toBe("cursor");
    expect((await research("GET", { cookie: authorCookie })).status).toBe(403);
    expect((await research("GET", {})).status).toBe(401);
  });

  it("keeps no page text in the table", async () => {
    await saveKey();
    await make("A question");
    expect(JSON.stringify(await db().select().from(researchPacks))).not.toContain("Page one.");
  });
});
