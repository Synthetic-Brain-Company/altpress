import { env } from "cloudflare:test";
import { createAuth } from "@altpress/auth";
import {
  CoreError,
  getEmailSettings,
  loadPostalAddress,
  saveEmailSettings,
  saveResendKey,
  sendIssue,
} from "@altpress/core";
import { createKeyRing } from "@altpress/crypto";
import { createDb, eq, issues, posts, subscribers, user } from "@altpress/db";
import { type BroadcastInput, createTestOutbox, type ResendBroadcasts } from "@altpress/email";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { outboxFor } from "../src/email";
import { createSendLock } from "../src/send-lock";
import { type LockClient, runSendIssue, type SendDeps } from "../src/send-workflow";
import { resetDatabase } from "./migrate";
import { addTopic } from "./topic";

const BASE_URL = "http://localhost:8787";
const AUTH_SECRET = "made-up-test-secret-that-is-long-enough-123456";
const MASTER_KEY = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
const RING = createKeyRing([{ version: 1, key: MASTER_KEY }]);
const OWNER_ID = "usr_00000000000000000000000a";
const owner = { type: "user", id: OWNER_ID, role: "owner" } as const;
const ADDRESS = "1 Example Road\nTown, 12345\nCountry";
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

function patch(cookie: string, email: Record<string, unknown>) {
  return app.request(
    `${BASE_URL}/api/v1/settings`,
    {
      method: "PATCH",
      headers: { cookie, "content-type": "application/json" },
      body: JSON.stringify({ email }),
    },
    testEnv,
  );
}

let counter = 0;
async function addPost() {
  counter += 1;
  const id = `pst_${String(counter).padStart(24, "0")}`;
  await db()
    .insert(posts)
    .values({
      id,
      title: `Post ${counter}`,
      slug: `post-${counter}`,
      content: JSON.stringify({
        type: "doc",
        content: [{ type: "paragraph", content: [{ type: "text", text: "The words of it." }] }],
      }),
      status: "published",
      createdByType: "user",
      createdById: OWNER_ID,
      publishedAt: new Date(),
    });
  return id;
}

/** Key, segment and sender address are saved, and one reader has confirmed. No postal address. */
async function connect(postalAddress?: string) {
  await saveResendKey(db(), RING, owner, "re_madeUpKeyForTests123");
  await saveEmailSettings(db(), RING, owner, {
    fromAddress: "hello@news.example.test",
    segmentId: "seg_made_up_1",
    ...(postalAddress === undefined ? {} : { postalAddress }),
  });
  await addTopic(db(), RING);
  await db().insert(subscribers).values({
    email: "reader@example.test",
    status: "confirmed",
    requestedAt: new Date(),
    confirmedAt: new Date(),
  });
}

const save = (postalAddress: string) => saveEmailSettings(db(), RING, owner, { postalAddress });

async function refusal(promise: Promise<unknown>): Promise<CoreError> {
  try {
    await promise;
  } catch (caught) {
    if (caught instanceof CoreError) return caught;
    throw caught;
  }
  throw new Error("It was not refused.");
}

beforeEach(async () => {
  await resetDatabase();
  counter = 0;
  outboxFor(testEnv).clear();
});

describe("saving the postal address", () => {
  it("is empty until it is saved, and is shown in the email settings", async () => {
    expect(await loadPostalAddress(db())).toBe("");
    expect((await getEmailSettings(db(), RING, owner)).postalAddress).toBe("");
    await save(ADDRESS);
    expect(await loadPostalAddress(db())).toBe(ADDRESS);
    expect((await getEmailSettings(db(), RING, owner)).postalAddress).toBe(ADDRESS);
  });

  it("trims lines, drops blank ones and accepts Windows line ends", async () => {
    await save("  1 Example Road  \r\n\r\n   \r\nTown, 12345 \nCountry\n");
    expect(await loadPostalAddress(db())).toBe(ADDRESS);
    // A line end that is only a carriage return (old Mac style) also splits the lines.
    await save("1 Example Road\rTown, 12345\rCountry");
    expect(await loadPostalAddress(db())).toBe(ADDRESS);
  });

  it("allows 5 lines of 120 characters, and no more", async () => {
    const full = Array.from({ length: 5 }, () => "x".repeat(120)).join("\n");
    await save(full);
    expect(await loadPostalAddress(db())).toBe(full);
    for (const bad of [
      "",
      "   \n  ",
      "a\nb\nc\nd\ne\nf",
      "x".repeat(121),
      "bad\u0000line",
      "tab\there",
    ]) {
      const refused = await refusal(save(bad));
      expect(refused.code).toBe("invalid_input");
      expect(refused.field).toBe("postalAddress");
      expect(refused.message).toContain("1 to 5 lines");
    }
    expect(await loadPostalAddress(db())).toBe(full);
  });

  it("leaves it alone when other settings change", async () => {
    await save(ADDRESS);
    await saveEmailSettings(db(), RING, owner, { fromName: "The Site" });
    expect(await loadPostalAddress(db())).toBe(ADDRESS);
  });

  it("is saved and read through the settings API, for the owner only", async () => {
    const ownerCookie = await signIn("owner@example.test", "owner");
    const editorCookie = await signIn("editor@example.test", "editor");
    const res = await patch(ownerCookie, { postalAddress: ADDRESS });
    expect(res.status).toBe(200);
    expect(((await res.json()) as { email: { postalAddress: string } }).email.postalAddress).toBe(
      ADDRESS,
    );
    const bad = await patch(ownerCookie, { postalAddress: "   " });
    expect(bad.status).toBe(400);
    expect(((await bad.json()) as { error: { field: string } }).error.field).toBe("postalAddress");
    expect((await patch(editorCookie, { postalAddress: "Elsewhere" })).status).toBe(403);
    expect(await loadPostalAddress(db())).toBe(ADDRESS);
  });
});

describe("asking to email readers", () => {
  it("is refused with a plain sentence until the postal address is set, and queues nothing", async () => {
    await connect();
    const postId = await addPost();
    const refused = await refusal(sendIssue(db(), RING, owner, postId));
    expect(refused.code).toBe("conflict");
    expect(refused.message).toContain("Add your postal address in Settings, Email sending");
    expect(await db().select().from(issues)).toHaveLength(0);
  });

  it("goes through once it is set", async () => {
    await connect(ADDRESS);
    const postId = await addPost();
    const result = await sendIssue(db(), RING, owner, postId);
    expect(result.outcome).toBe("queued");
  });

  it("gives the same 409 over the API", async () => {
    await connect();
    const postId = await addPost();
    const cookie = await signIn("owner@example.test", "owner");
    const res = await app.request(
      `${BASE_URL}/api/v1/issues`,
      {
        method: "POST",
        headers: { cookie, "content-type": "application/json" },
        body: JSON.stringify({ postId }),
      },
      testEnv,
    );
    expect(res.status).toBe(409);
    expect(((await res.json()) as { error: { message: string } }).error.message).toContain(
      "postal address",
    );
  });
});

describe("the send run", () => {
  const store = new Map<string, unknown>();
  const lock = createSendLock({
    async get(key) {
      return store.get(key);
    },
    async put(key, value) {
      store.set(key, value);
    },
  });
  function fakeStep() {
    return {
      async do(_name: string, a: unknown, b?: unknown) {
        return await ((typeof a === "function" ? a : b) as () => Promise<unknown>)();
      },
      async sleepUntil() {},
    } as unknown as Pick<import("cloudflare:workers").WorkflowStep, "do" | "sleepUntil">;
  }
  function fakeResend() {
    const made: BroadcastInput[] = [];
    const api: ResendBroadcasts = {
      async createBroadcast(input) {
        made.push(input);
        return "bc_made_up_1";
      },
      async sendBroadcast() {},
      async getBroadcastStatus() {
        return "draft";
      },
    };
    const deps: SendDeps = { lock: lock as LockClient, broadcasts: () => api, sync: async () => 0 };
    return { made, deps };
  }
  async function queued() {
    store.clear();
    const postId = await addPost();
    const [row] = await db()
      .insert(issues)
      .values({ postId, requestedByType: "user", requestedById: OWNER_ID })
      .returning();
    return (row as typeof issues.$inferSelect).id;
  }

  it("prints the address in the HTML and the text of the broadcast", async () => {
    await connect(ADDRESS);
    const issueId = await queued();
    const resend = fakeResend();
    await runSendIssue(testEnv, { issueId }, fakeStep(), resend.deps);
    expect(resend.made).toHaveLength(1);
    expect(resend.made[0]?.html).toContain("1 Example Road<br>Town, 12345<br>Country");
    expect(resend.made[0]?.text).toContain("1 Example Road\nTown, 12345\nCountry");
    const [row] = await db().select().from(issues).where(eq(issues.id, issueId));
    expect(row?.status).toBe("sent");
  });

  it("fails an issue that was queued before an address was set, in words, and sends nothing", async () => {
    await connect();
    const issueId = await queued();
    const resend = fakeResend();
    await runSendIssue(testEnv, { issueId }, fakeStep(), resend.deps).catch(() => undefined);
    expect(resend.made).toHaveLength(0);
    const [row] = await db().select().from(issues).where(eq(issues.id, issueId));
    expect(row?.status).toBe("failed");
    expect(row?.failure).toContain("Add your postal address in Settings, Email sending");
  });
});

describe("the test email", () => {
  it("shows the address as the readers will see it", async () => {
    await save(ADDRESS);
    const postId = await addPost();
    const cookie = await signIn("owner@example.test", "owner");
    const res = await app.request(
      `${BASE_URL}/api/v1/issues/test`,
      {
        method: "POST",
        headers: { cookie, "content-type": "application/json" },
        body: JSON.stringify({ postId }),
      },
      testEnv,
    );
    expect(res.status).toBe(200);
    const mail = outboxFor(testEnv).messages[0];
    expect(mail?.html).toContain("1 Example Road<br>Town, 12345<br>Country");
    expect(mail?.text).toContain("1 Example Road");
  });

  it("still works without an address: a test never reaches a reader", async () => {
    const postId = await addPost();
    const cookie = await signIn("owner@example.test", "owner");
    const res = await app.request(
      `${BASE_URL}/api/v1/issues/test`,
      {
        method: "POST",
        headers: { cookie, "content-type": "application/json" },
        body: JSON.stringify({ postId }),
      },
      testEnv,
    );
    expect(res.status).toBe(200);
    expect(outboxFor(testEnv).messages[0]?.html).not.toContain("<br>");
  });
});
