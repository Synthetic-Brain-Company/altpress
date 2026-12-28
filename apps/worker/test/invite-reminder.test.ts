import { env } from "cloudflare:test";
import { createAuth } from "@altpress/auth";
import {
  claimInvites,
  claimReminders,
  countRemindable,
  countWaitingInvites,
  importSubscribers,
  readInviteRun,
  recordInviteRunEnded,
  recordInviteRunStarted,
  releaseReminder,
  saveEmailSettings,
} from "@altpress/core";
import { createKeyRing } from "@altpress/crypto";
import { activityEntries, createDb, eq, subscribers, user } from "@altpress/db";
import { createTestOutbox } from "@altpress/email";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app";
import { outboxFor } from "../src/email";
import { sendInviteBatch } from "../src/invite-batch";
import { runSendInvites } from "../src/invites-workflow";
import { resetDatabase } from "./migrate";

const BASE_URL = "http://localhost:8787";
const AUTH_SECRET = "made-up-test-secret-that-is-long-enough-123456";
const key32 = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
const MASTER_KEY = key32();
const testEnv = {
  ...env,
  ENV: "test",
  SITE_URL: BASE_URL,
  BETTER_AUTH_SECRET: AUTH_SECRET,
  MASTER_KEY,
  FINGERPRINT_KEY: key32(),
} as unknown as Env;
const db = () => createDb(env.DB);
const ownerId = "usr_00000000000000000000000a";
const owner = { type: "user", id: ownerId, role: "owner" } as const;
const editor = { type: "user", id: "usr_00000000000000000000000b", role: "editor" } as const;
const people = (n: number) =>
  Array.from({ length: n }, (_, i) => `p${String(i).padStart(3, "0")}@example.com`);
async function add(emails: string[]) {
  for (let i = 0; i < emails.length; i += 100) {
    const part = emails.slice(i, i + 100);
    await importSubscribers(db(), owner, {
      source: "csv",
      people: part.map((email) => ({ email })),
    });
  }
}
const saveAddress = () =>
  saveEmailSettings(db(), createKeyRing([{ version: 1, key: MASTER_KEY }]), owner, {
    postalAddress: "1 Example Road\nTown, 12345",
  });
const sentMail = () => outboxFor({ ENV: "test" }).messages;

beforeEach(async () => {
  await resetDatabase();
  outboxFor({ ENV: "test" }).clear();
});

const DAY = 86_400_000;
/** Three days ago: a link made then has ended a day ago. */
const THEN = () => new Date(Date.now() - 3 * DAY);
const byEmail = async (email: string) =>
  (await db().select().from(subscribers).where(eq(subscribers.email, email)))[0];
const batch = (
  actor: Parameters<typeof sendInviteBatch>[1],
  limit: number,
  kind: "invite" | "reminder",
) => sendInviteBatch(testEnv, actor, undefined, limit, kind);

/** People who got the first email three days ago, so their link has ended. */
async function askedLongAgo(emails: string[]) {
  await add(emails);
  await claimInvites(db(), owner, THEN(), 100);
}

describe("who can get the reminder", () => {
  it("is a person asked before, with an ended link, who got no reminder", async () => {
    await add(["never@example.com", "ended@example.com", "live@example.com", "gone@example.com"]);
    await claimInvites(db(), owner, THEN(), 100);
    // Everyone has an ended link now. One clicked a while ago, one left, one is asked again today.
    await db()
      .update(subscribers)
      .set({ status: "confirmed" })
      .where(eq(subscribers.email, "gone@example.com"));
    await db()
      .update(subscribers)
      .set({ tokenHash: null, tokenExpiresAt: null })
      .where(eq(subscribers.email, "never@example.com"));
    await db()
      .update(subscribers)
      .set({ tokenExpiresAt: new Date(Date.now() + DAY) })
      .where(eq(subscribers.email, "live@example.com"));
    expect(await countRemindable(db(), owner)).toBe(1);
    expect(await countWaitingInvites(db(), owner)).toBe(1);
    const next = await claimReminders(db(), owner);
    expect(next.map((i) => i.email)).toEqual(["ended@example.com"]);
  });

  it("leaves out people who left, and people who did not come from an import", async () => {
    await askedLongAgo(["a@example.com", "b@example.com", "c@example.com"]);
    await db()
      .update(subscribers)
      .set({ status: "unsubscribed" })
      .where(eq(subscribers.email, "a@example.com"));
    await db()
      .update(subscribers)
      .set({ source: "site" })
      .where(eq(subscribers.email, "b@example.com"));
    expect(await countRemindable(db(), owner)).toBe(1);
  });

  it("is for the owner only", async () => {
    for (const fn of [() => countRemindable(db(), editor), () => claimReminders(db(), editor)]) {
      await expect(fn()).rejects.toMatchObject({ code: "not_allowed" });
    }
  });
});

describe("claimReminders", () => {
  it("gives a new link, marks the person reminded, and never asks a person twice", async () => {
    await askedLongAgo(["a@example.com"]);
    const before = await byEmail("a@example.com");
    const [one] = await claimReminders(db(), owner);
    expect(one?.email).toBe("a@example.com");
    const after = await byEmail("a@example.com");
    expect(after?.tokenHash).not.toBe(before?.tokenHash);
    expect(after?.tokenHash).not.toBeNull();
    expect(after?.remindedAt).toBeInstanceOf(Date);
    expect(after?.tokenExpiresAt?.getTime()).toBeGreaterThan(Date.now());
    expect(await claimReminders(db(), owner)).toEqual([]);
    expect(await countRemindable(db(), owner)).toBe(0);
    // Not even once the new link has ended.
    expect(await countRemindable(db(), owner, new Date(Date.now() + 5 * DAY))).toBe(0);
  });

  it("never gives one person two links when two calls run at once", async () => {
    await askedLongAgo(people(8));
    const [one, two] = await Promise.all([
      claimReminders(db(), owner),
      claimReminders(db(), owner),
    ]);
    const all = [...one, ...two].map((i) => i.email);
    expect(new Set(all).size).toBe(all.length);
    expect(all).toHaveLength(8);
  });

  it("takes only the next few, and gives a failed one back", async () => {
    await askedLongAgo(people(5));
    const got = await claimReminders(db(), owner, new Date(), 2);
    expect(got).toHaveLength(2);
    expect(await countRemindable(db(), owner)).toBe(3);
    await releaseReminder(db(), (await byEmail(got[0]?.email ?? ""))?.id ?? "");
    expect(await countRemindable(db(), owner)).toBe(4);
    expect((await byEmail(got[0]?.email ?? ""))?.remindedAt).toBeNull();
  });
});

describe("the reminder email", () => {
  it("has its own words, the confirm link, the stop link and the postal address", async () => {
    await saveAddress();
    await askedLongAgo(["a@example.com"]);
    const result = await batch(owner, 10, "reminder");
    expect(result).toMatchObject({ ok: true, sent: 1, failed: 0, waiting: 0, problem: null });
    const [mail] = sentMail();
    expect(mail?.to).toBe("a@example.com");
    expect(mail?.subject).toMatch(/^Reminder: please confirm your subscription to /);
    expect(mail?.text).toContain("This is the one reminder.");
    expect(mail?.text).toMatch(/\/confirm\/[0-9A-Za-z_-]+/);
    expect(mail?.text).toMatch(/\/unsubscribe\//);
    expect(mail?.text).toContain("1 Example Road");
    expect(mail?.headers?.["List-Unsubscribe-Post"]).toBe("List-Unsubscribe=One-Click");
    expect(mail?.idempotencyKey).toMatch(/^remind-/);
  });

  it("says how many can still get a reminder, not how many were never asked", async () => {
    await saveAddress();
    await askedLongAgo(["a@example.com", "b@example.com", "c@example.com"]);
    await add(["new1@example.com", "new2@example.com"]);
    const first = await batch(owner, 2, "reminder");
    expect(first).toMatchObject({ ok: true, sent: 2, waiting: 1 });
    const rest = await batch(owner, 2, "invite");
    expect(rest).toMatchObject({ ok: true, sent: 2, waiting: 0 });
  });

  it("is sent once: a second run sends nothing, and the first email does not pick these people", async () => {
    await saveAddress();
    await askedLongAgo(["a@example.com"]);
    expect(await batch(owner, 10, "invite")).toMatchObject({ ok: true, sent: 0 });
    await batch(owner, 10, "reminder");
    outboxFor({ ENV: "test" }).clear();
    expect(await batch(owner, 10, "reminder")).toMatchObject({ ok: true, sent: 0, failed: 0 });
    expect(sentMail()).toHaveLength(0);
  });

  it("stops at a failed send, gives the person back, and keeps the count in the log", async () => {
    await saveAddress();
    await askedLongAgo(["a@example.com", "b@example.com"]);
    const outbox = outboxFor({ ENV: "test" });
    const spy = vi.spyOn(outbox, "send").mockRejectedValue(new Error("no"));
    const result = await batch(owner, 10, "reminder");
    spy.mockRestore();
    expect(result).toMatchObject({ ok: true, sent: 0, failed: 2 });
    expect(await countRemindable(db(), owner)).toBe(2);
    await batch(owner, 10, "reminder");
    expect(sentMail()).toHaveLength(2);
    const log = await db()
      .select()
      .from(activityEntries)
      .where(eq(activityEntries.action, "subscribers.reminded"));
    expect(log.map((row) => JSON.parse(row.details))).toEqual([
      { sent: 0, failed: 2 },
      { sent: 2, failed: 0 },
    ]);
    expect(JSON.stringify(log)).not.toContain("@");
  });

  it("needs the postal address, like the first email", async () => {
    await askedLongAgo(["a@example.com"]);
    expect(await batch(owner, 10, "reminder")).toMatchObject({ ok: false, code: "conflict" });
    expect((await byEmail("a@example.com"))?.remindedAt).toBeNull();
  });
});

describe("the run kind", () => {
  it("is kept from the start to the end, and an old entry is the first email", async () => {
    await recordInviteRunStarted(db(), owner, "reminder");
    const running = await readInviteRun(db(), owner);
    expect(running).toMatchObject({ state: "running", kind: "reminder" });
    await recordInviteRunEnded(db(), owner, { sent: 3, failed: 0, problem: null }, "reminder");
    const done = await readInviteRun(db(), owner);
    expect(done).toMatchObject({ state: "idle", kind: null, last: { sent: 3, kind: "reminder" } });
    await db().delete(activityEntries);
    await db()
      .insert(activityEntries)
      .values({
        id: "act_000000000000000000000001",
        actorType: "user",
        actorId: ownerId,
        action: "subscribers.invites_ended",
        targetType: "import",
        details: JSON.stringify({ sent: 2, failed: 0, problem: null }),
      });
    expect((await readInviteRun(db(), owner)).last).toMatchObject({ kind: "invite", sent: 2 });
  });

  it("is written by the background run", async () => {
    await saveAddress();
    await db().insert(user).values({
      id: ownerId,
      name: "Example Owner",
      email: "owner@example.test",
      emailVerified: true,
      role: "owner",
    });
    await askedLongAgo(people(3));
    const real = {
      do: async (_name: string, a: unknown, b?: unknown) =>
        ((typeof a === "function" ? a : b) as () => Promise<unknown>)(),
    } as never;
    await runSendInvites(testEnv, { ownerId, kind: "reminder" }, real, (actor, limit) =>
      batch(actor, limit, "reminder"),
    );
    expect(sentMail()).toHaveLength(3);
    expect((await readInviteRun(db(), owner)).last).toMatchObject({ kind: "reminder", sent: 3 });
  });
});

describe("the reminder routes", () => {
  async function signIn(email: string, role: "owner" | "editor") {
    await db().insert(user).values({ name: "Example Person", email, emailVerified: true, role });
    const outbox = createTestOutbox({ ENV: "test" });
    const auth = createAuth({ db: db(), email: outbox, secret: AUTH_SECRET, baseURL: BASE_URL });
    const headers = new Headers({ origin: BASE_URL, host: "localhost:8787" });
    await auth.api.signInMagicLink({ body: { email }, headers });
    const url = outbox.messages.at(-1)?.text.match(/https?:\/\/\S+/)?.[0] ?? "";
    const token = new URL(url || BASE_URL).searchParams.get("token") ?? "";
    const response = await auth.api.magicLinkVerify({
      query: { token },
      headers,
      asResponse: true,
    });
    return response.headers
      .getSetCookie()
      .map((line) => line.split(";")[0])
      .filter((pair) => pair?.includes("session_token"))
      .join("; ");
  }
  const starts: { ownerId: string; kind?: string }[] = [];
  const run = (headers: Record<string, string>, body: string) =>
    createApp({
      startInvites: async (p) => {
        starts.push(p);
        return true;
      },
    }).request(
      `${BASE_URL}/api/v1/invites/run`,
      {
        method: "POST",
        headers: { ...headers, origin: BASE_URL, "content-type": "application/json" },
        body,
      },
      testEnv,
    );

  beforeEach(() => {
    starts.length = 0;
  });

  it("counts reminders on GET", async () => {
    await askedLongAgo(["a@example.com", "b@example.com"]);
    await add(["new@example.com"]);
    const cookie = await signIn("owner@example.test", "owner");
    const res = await createApp().request(
      `${BASE_URL}/api/v1/invites`,
      { headers: { cookie, origin: BASE_URL } },
      testEnv,
    );
    const { data } = (await res.json()) as { data: { waiting: number; reminders: number } };
    expect(data).toMatchObject({ waiting: 1, reminders: 2 });
  });

  it("starts a reminder run, and says which kind is running", async () => {
    await saveAddress();
    await askedLongAgo(["a@example.com", "b@example.com"]);
    const cookie = await signIn("owner@example.test", "owner");
    const res = await run({ cookie }, JSON.stringify({ kind: "reminder" }));
    expect(res.status).toBe(202);
    expect(await res.json()).toEqual({ data: { started: true, waiting: 2, running: true } });
    expect(starts).toEqual([{ ownerId: expect.stringMatching(/^usr_/), kind: "reminder" }]);
    const got = await createApp().request(
      `${BASE_URL}/api/v1/invites`,
      { headers: { cookie, origin: BASE_URL } },
      testEnv,
    );
    expect(((await got.json()) as { data: { run: { kind: string } } }).data.run.kind).toBe(
      "reminder",
    );
  });

  it("starts nothing when nobody can get a reminder, and the first email is the default", async () => {
    await saveAddress();
    await add(["new@example.com"]);
    const cookie = await signIn("owner@example.test", "owner");
    expect(await (await run({ cookie }, JSON.stringify({ kind: "reminder" }))).json()).toEqual({
      data: { started: false, waiting: 0, running: false },
    });
    expect(starts).toHaveLength(0);
    expect((await run({ cookie }, "")).status).toBe(202);
    expect(starts[0]?.kind).toBe("invite");
  });

  it("refuses a kind that is not known, and a body with other fields", async () => {
    await saveAddress();
    await askedLongAgo(["a@example.com"]);
    const cookie = await signIn("owner@example.test", "owner");
    for (const body of [
      JSON.stringify({ kind: "blast" }),
      JSON.stringify({ kind: "reminder", all: true }),
      "not json",
    ]) {
      expect((await run({ cookie }, body)).status).toBe(400);
    }
    expect(starts).toHaveLength(0);
  });

  it("is for the owner only", async () => {
    await saveAddress();
    await askedLongAgo(["a@example.com"]);
    expect((await run({}, "{}")).status).toBe(401);
    const editorCookie = await signIn("editor@example.test", "editor");
    expect((await run({ cookie: editorCookie }, JSON.stringify({ kind: "reminder" }))).status).toBe(
      403,
    );
    expect(starts).toHaveLength(0);
  });
});
