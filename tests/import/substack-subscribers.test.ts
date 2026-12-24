import { env } from "cloudflare:test";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../../apps/worker/src/app";
import { runClock } from "../../apps/worker/src/clock";
import { resetDatabase } from "../../apps/worker/test/migrate";
import { createAuth } from "../../packages/auth/src/index";
import { listUnsyncedSubscribers } from "../../packages/core/src/index";
import { ApiProblem } from "../../packages/dashboard/src/lib/settings-api";
import {
  importPeople,
  type PeopleResult,
} from "../../packages/dashboard/src/lib/substack-subscribers";
import { createDb, subscribers, user } from "../../packages/db/src/index";
import { createTestOutbox } from "../../packages/email/src/index";
import {
  listCsvSubscribers,
  listSubstackPosts,
  listSubstackSubscribers,
} from "../../packages/importers/src/index";
import fixture from "../fixtures/substack-example.zip.b64?raw";

// The Substack export in tests/fixtures is made up. The test runs the same steps as the dashboard:
// read the email list in the zip, then send the people to the server in parts.

const BASE_URL = "http://localhost:8787";
const AUTH_SECRET = "made-up-test-secret-that-is-long-enough-123456";
const MASTER_KEY = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
const testEnv = {
  ...env,
  ENV: "test",
  SITE_URL: BASE_URL,
  BETTER_AUTH_SECRET: AUTH_SECRET,
  MASTER_KEY,
} as unknown as Env;
const db = () => createDb(env.DB);

function zipFile(): Blob {
  const text = atob(fixture.trim());
  return new Blob([Uint8Array.from(text, (char) => char.charCodeAt(0))]);
}

async function signIn() {
  await db().insert(user).values({
    name: "Example Owner",
    email: "owner@example.test",
    emailVerified: true,
    role: "owner",
  });
  const outbox = createTestOutbox({ ENV: "test" });
  const auth = createAuth({ db: db(), email: outbox, secret: AUTH_SECRET, baseURL: BASE_URL });
  const headers = new Headers({ origin: BASE_URL, host: "localhost:8787" });
  await auth.api.signInMagicLink({ body: { email: "owner@example.test" }, headers });
  const url = outbox.messages.at(-1)?.text.match(/https?:\/\/\S+/)?.[0] ?? "";
  const token = new URL(url || BASE_URL).searchParams.get("token") ?? "";
  const response = await auth.api.magicLinkVerify({ query: { token }, headers, asResponse: true });
  return response.headers
    .getSetCookie()
    .map((line) => line.split(";")[0])
    .filter((pair) => pair?.includes("session_token"))
    .join("; ");
}

beforeEach(async () => {
  await resetDatabase();
});

/** The way the dashboard sends people: a call to the site, with the owner's session. */
function sender(app: ReturnType<typeof createApp>, cookie: string) {
  return async (people: unknown): Promise<PeopleResult> => {
    const res = await app.request(
      `${BASE_URL}/api/v1/imports/substack/subscribers`,
      {
        method: "POST",
        headers: { cookie, "content-type": "application/json", origin: BASE_URL },
        body: JSON.stringify({ people }),
      },
      testEnv,
    );
    const json = (await res.json()) as {
      data?: PeopleResult;
      error?: { code: string; message: string };
    };
    if (!res.ok || !json.data) {
      throw new ApiProblem(json.error?.code ?? "x", json.error?.message ?? "failed", null);
    }
    return json.data;
  };
}

describe("a Substack export, the people", () => {
  it("reads the email list, and the posts import does not touch it", async () => {
    const found = await listSubstackSubscribers(zipFile());
    expect(found?.file).toBe("email_list.example.csv");
    expect(found?.people).toEqual([
      { email: "reader.one@example.com", joinedAt: "2026-01-10T00:00:00.000Z" },
      { email: "reader.two@example.org", joinedAt: "2026-02-01T00:00:00.000Z" },
    ]);
    expect((await listSubstackPosts(zipFile())).posts.length).toBeGreaterThan(0);
  });

  it("adds them as waiting to confirm, with their join days, and nothing else happens", async () => {
    const cookie = await signIn();
    const found = await listSubstackSubscribers(zipFile());
    const result = await importPeople(found?.people ?? [], sender(createApp(), cookie), () => {});
    expect(result).toMatchObject({ added: 2, already: 0, invalid: 0, failed: 0, stopped: "none" });

    const rows = await db().select().from(subscribers).orderBy(subscribers.email);
    expect(
      rows.map((row) => [row.email, row.status, row.source, row.requestedAt.toISOString()]),
    ).toEqual([
      ["reader.one@example.com", "pending", "substack", "2026-01-10T00:00:00.000Z"],
      ["reader.two@example.org", "pending", "substack", "2026-02-01T00:00:00.000Z"],
    ]);
    expect(rows.every((row) => row.tokenHash === null && row.resendSyncedAt === null)).toBe(true);

    // The 5-minute clock does not sync them or change them.
    await runClock(db(), new Date(), env.BUCKET);
    expect(await listUnsyncedSubscribers(db(), 10)).toEqual([]);
    expect(await db().select().from(subscribers).orderBy(subscribers.email)).toEqual(rows);
  });

  it("can be run again with no copies", async () => {
    const cookie = await signIn();
    const found = await listSubstackSubscribers(zipFile());
    const app = createApp();
    await importPeople(found?.people ?? [], sender(app, cookie), () => {});
    const again = await importPeople(found?.people ?? [], sender(app, cookie), () => {});
    expect(again).toMatchObject({ added: 0, already: 2 });
    expect(await db().select().from(subscribers)).toHaveLength(2);
  });
});

describe("a CSV file, the people", () => {
  it("is read in the browser and added as waiting, with the source csv", async () => {
    const cookie = await signIn();
    const csv = new Blob([
      "Email,Name,Created At\nOne@Example.com,A,2026-03-01\ntwo@example.org,B,\nbad,C,\n",
    ]);
    const found = await listCsvSubscribers(csv);
    expect(found.invalid).toBe(1);
    const app = createApp();
    const send = async (people: unknown): Promise<PeopleResult> => {
      const res = await app.request(
        `${BASE_URL}/api/v1/imports/subscribers`,
        {
          method: "POST",
          headers: { cookie, "content-type": "application/json", origin: BASE_URL },
          body: JSON.stringify({ people }),
        },
        testEnv,
      );
      return ((await res.json()) as { data: PeopleResult }).data;
    };
    const result = await importPeople(found.people, send, () => {});
    expect(result).toMatchObject({ added: 2, already: 0, failed: 0 });
    const rows = await db().select().from(subscribers).orderBy(subscribers.email);
    expect(
      rows.map((row) => [
        row.email,
        row.status,
        row.source,
        row.requestedAt.toISOString().slice(0, 10),
      ]),
    ).toEqual([
      ["one@example.com", "pending", "csv", "2026-03-01"],
      ["two@example.org", "pending", "csv", new Date().toISOString().slice(0, 10)],
    ]);
  });
});
