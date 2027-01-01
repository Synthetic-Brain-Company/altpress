import { env } from "cloudflare:test";
import { createAuth } from "@altpress/auth";
import { createAgentKey } from "@altpress/core";
import { consents, createDb, subscribers, user } from "@altpress/db";
import { createTestOutbox } from "@altpress/email";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { resetDatabase } from "./migrate";

const BASE_URL = "http://localhost:8787";
const AUTH_SECRET = "made-up-test-secret-that-is-long-enough-123456";
const MASTER_KEY = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
const owner = { type: "user", id: "usr_00000000000000000000000a", role: "owner" } as const;

const testEnv = {
  ...env,
  ENV: "test",
  SITE_URL: BASE_URL,
  BETTER_AUTH_SECRET: AUTH_SECRET,
  MASTER_KEY,
} as unknown as Env;
const db = () => createDb(env.DB);
const app = createApp();

async function signIn(email: string, role: "owner" | "editor" | "author") {
  await db().insert(user).values({ name: "Example Person", email, emailVerified: true, role });
  const outbox = createTestOutbox({ ENV: "test" });
  const auth = createAuth({ db: db(), email: outbox, secret: AUTH_SECRET, baseURL: BASE_URL });
  const headers = new Headers({ origin: BASE_URL, host: "localhost:8787" });
  await auth.api.signInMagicLink({ body: { email }, headers });
  const url = outbox.messages.at(-1)?.text.match(/https?:\/\/\S+/)?.[0] ?? "";
  const token = new URL(url || BASE_URL).searchParams.get("token") ?? "";
  const response = await auth.api.magicLinkVerify({ query: { token }, headers, asResponse: true });
  return response.headers
    .getSetCookie()
    .map((line) => line.split(";")[0])
    .filter((pair) => pair?.includes("session_token"))
    .join("; ");
}

const get = (id: string, headers: Record<string, string>) =>
  app.request(`${BASE_URL}/api/v1/subscribers/${id}`, { headers }, testEnv);

const DAY = 24 * 60 * 60 * 1000;

async function addReader(values: Partial<typeof subscribers.$inferInsert> = {}) {
  const [row] = await db()
    .insert(subscribers)
    .values({
      email: "reader@example.test",
      status: "confirmed",
      requestedAt: new Date(Date.now() - 10 * DAY),
      confirmedAt: new Date(Date.now() - 9 * DAY),
      ...values,
    })
    .returning({ id: subscribers.id });
  return row?.id ?? "";
}

beforeEach(async () => {
  await resetDatabase();
});

describe("GET /api/v1/subscribers/{id}", () => {
  it("answers with the reader and a timeline, newest first", async () => {
    const id = await addReader({ remindedAt: new Date(Date.now() - 9.5 * DAY) });
    await db()
      .insert(consents)
      .values([
        {
          subscriberId: id,
          level: 2,
          given: true,
          wording: "reading-insights-1",
          source: "confirm_page",
          createdAt: new Date(Date.now() - 8.9 * DAY),
        },
        {
          subscriberId: id,
          level: 2,
          given: false,
          wording: "reading-insights-1",
          source: "preferences_page",
          createdAt: new Date(Date.now() - 2 * DAY),
        },
      ]);
    const cookie = await signIn("owner@example.test", "owner");
    const res = await get(id, { cookie });
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const { data } = (await res.json()) as {
      data: {
        id: string;
        email: string;
        status: string;
        source: string;
        readingInsights: boolean;
        timeline: { kind: string; at: string }[];
      };
    };
    expect(data).toMatchObject({
      id,
      email: "reader@example.test",
      status: "confirmed",
      source: "site",
      readingInsights: false,
    });
    expect(data.timeline.map((event) => event.kind)).toEqual([
      "insights_withdrawn",
      "insights_agreed",
      "confirmed",
      "reminded",
      "asked",
    ]);
    const times = data.timeline.map((event) => Date.parse(event.at));
    expect([...times].sort((a, b) => b - a)).toEqual(times);
  });

  it("holds no token, no IP and no Resend ID", async () => {
    const id = await addReader({ tokenHash: "a".repeat(64), resendSyncedAt: new Date() });
    const cookie = await signIn("owner@example.test", "owner");
    const text = await (await get(id, { cookie })).text();
    expect(text).not.toContain("a".repeat(64));
    for (const word of ["token", "ip", "resend", "Resend"]) {
      expect(Object.keys(JSON.parse(text).data)).not.toContain(word);
    }
  });

  it("gives a reader who never confirmed a short timeline", async () => {
    const id = await addReader({ status: "pending", confirmedAt: null });
    const cookie = await signIn("owner@example.test", "owner");
    const body = (await (await get(id, { cookie })).json()) as {
      data: { timeline: { kind: string }[] };
    };
    expect(body.data.timeline.map((event) => event.kind)).toEqual(["asked"]);
  });

  it("says 404 for an ID that no reader has", async () => {
    const cookie = await signIn("owner@example.test", "owner");
    const res = await get("sub_doesnotexist0000000000", { cookie });
    expect(res.status).toBe(404);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe("not_found");
  });

  it("lets an editor read, keeps an author out, and answers 401 with no sign-in", async () => {
    const id = await addReader();
    const editor = await signIn("editor@example.test", "editor");
    expect((await get(id, { cookie: editor })).status).toBe(200);
    const author = await signIn("author@example.test", "author");
    expect((await get(id, { cookie: author })).status).toBe(403);
    expect((await get(id, {})).status).toBe(401);
  });

  it("works for a key with subscribers:read and not for one with only subscribers:count", async () => {
    const id = await addReader();
    const reading = await createAgentKey(db(), owner, {
      name: "Reader key",
      scopes: ["subscribers:read"],
    });
    const counting = await createAgentKey(db(), owner, {
      name: "Count key",
      scopes: ["subscribers:count"],
    });
    const ok = await get(id, { authorization: `Bearer ${reading.secret}` });
    expect(ok.status).toBe(200);
    const no = await get(id, { authorization: `Bearer ${counting.secret}` });
    expect(no.status).toBe(403);
  });
});
