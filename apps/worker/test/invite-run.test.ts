import { env } from "cloudflare:test";
import { createAuth } from "@altpress/auth";
import {
  countLiveInvites,
  INVITE_RUN_STALE_MS,
  importSubscribers,
  readInviteRun,
  recordInviteRunEnded,
  recordInviteRunStarted,
  saveEmailSettings,
} from "@altpress/core";
import { createKeyRing } from "@altpress/crypto";
import { activityEntries, createDb, eq, subscribers, user } from "@altpress/db";
import { createTestOutbox } from "@altpress/email";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { outboxFor } from "../src/email";
import { sendInviteBatch } from "../src/invite-batch";
import { startInvitesWorkflow } from "../src/invites-start";
import { INVITES_PER_STEP, MAX_STEPS, runSendInvites } from "../src/invites-workflow";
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

/** A step that runs its work at once, and keeps the names of the steps it ran. */
function fakeStep() {
  const names: string[] = [];
  return {
    names,
    step: {
      do: async (name: string, a: unknown, b?: unknown) => {
        names.push(name);
        const work = (typeof a === "function" ? a : b) as () => Promise<unknown>;
        return work();
      },
    } as never,
  };
}
const batch = (actor: Parameters<typeof sendInviteBatch>[1], limit: number) =>
  sendInviteBatch(testEnv, actor, undefined, limit);

describe("the run state", () => {
  it("is idle until a run starts, running after, and idle again when it ends", async () => {
    const t = new Date("2026-12-26T10:00:00Z");
    expect(await readInviteRun(db(), owner, t)).toEqual({
      state: "idle",
      kind: null,
      startedAt: null,
      last: null,
    });
    await recordInviteRunStarted(db(), owner);
    const running = await readInviteRun(db(), owner);
    expect(running.state).toBe("running");
    expect(running.last).toBeNull();
    await recordInviteRunEnded(db(), owner, { sent: 4, failed: 1, problem: "A problem." });
    const done = await readInviteRun(db(), owner);
    expect(done.state).toBe("idle");
    expect(done.last).toMatchObject({ sent: 4, failed: 1, problem: "A problem." });
    await recordInviteRunStarted(db(), owner);
    const again = await readInviteRun(db(), owner);
    expect(again.state).toBe("running");
    expect(again.last).toMatchObject({ sent: 4 });
  });

  it("calls a run stopped when it never wrote its end", async () => {
    await recordInviteRunStarted(db(), owner);
    const later = new Date(Date.now() + INVITE_RUN_STALE_MS + 60_000);
    expect((await readInviteRun(db(), owner, later)).state).toBe("idle");
    const soon = new Date(Date.now() + INVITE_RUN_STALE_MS - 60_000);
    expect((await readInviteRun(db(), owner, soon)).state).toBe("running");
    expect(INVITE_RUN_STALE_MS).toBe(30 * 60 * 1000);
  });

  it("is for the owner only", async () => {
    for (const fn of [
      () => readInviteRun(db(), editor),
      () => recordInviteRunStarted(db(), editor),
      () => recordInviteRunEnded(db(), editor, { sent: 0, failed: 0, problem: null }),
      () => countLiveInvites(db(), editor),
    ]) {
      await expect(fn()).rejects.toMatchObject({ code: "not_allowed" });
    }
  });

  it("counts people who have a working link", async () => {
    await saveAddress();
    await add(people(3));
    expect(await countLiveInvites(db(), owner)).toBe(0);
    await batch(owner, 2);
    expect(await countLiveInvites(db(), owner)).toBe(2);
    expect(await countLiveInvites(db(), owner, new Date(Date.now() + 3 * 86_400_000))).toBe(0);
  });
});

describe("runSendInvites", () => {
  it("sends to everyone in parts, then writes how it ended", async () => {
    await saveAddress();
    await db().insert(user).values({
      id: ownerId,
      name: "Example Owner",
      email: "owner@example.test",
      emailVerified: true,
      role: "owner",
    });
    await add(people(120));
    const { step, names } = fakeStep();
    await recordInviteRunStarted(db(), owner);
    await runSendInvites(testEnv, { ownerId }, step, (actor, limit) => batch(actor, limit));
    expect(sentMail()).toHaveLength(120);
    expect(INVITES_PER_STEP).toBe(50);
    expect(names).toEqual([
      "check the owner",
      "send part 1",
      "send part 2",
      "send part 3",
      "write how it ended",
    ]);
    const run = await readInviteRun(db(), owner);
    expect(run.state).toBe("idle");
    expect(run.last).toMatchObject({ sent: 120, failed: 0, problem: null });
  });

  it("stops at the first problem, keeps the count, and gives the rest back", async () => {
    await saveAddress();
    await db().insert(user).values({
      id: ownerId,
      name: "Example Owner",
      email: "owner@example.test",
      emailVerified: true,
      role: "owner",
    });
    await add(people(10));
    const { step } = fakeStep();
    await runSendInvites(testEnv, { ownerId }, step, async (actor, limit) => {
      const result = await batch(actor, limit);
      return result.ok ? { ...result, sent: 3, failed: 7, problem: "No key." } : result;
    });
    const run = await readInviteRun(db(), owner);
    expect(run.last).toEqual(expect.objectContaining({ sent: 3, failed: 7, problem: "No key." }));
  });

  it("says why when setup is missing, and sends nothing", async () => {
    await db().insert(user).values({
      id: ownerId,
      name: "Example Owner",
      email: "owner@example.test",
      emailVerified: true,
      role: "owner",
    });
    await add(people(2));
    const { step } = fakeStep();
    await runSendInvites(testEnv, { ownerId }, step, (actor, limit) => batch(actor, limit));
    expect(sentMail()).toHaveLength(0);
    expect((await readInviteRun(db(), owner)).last).toMatchObject({
      sent: 0,
      problem: "Add your postal address in Settings, Email sending, first.",
    });
  });

  it("refuses to run for someone who is not the owner", async () => {
    await saveAddress();
    await db().insert(user).values({
      id: ownerId,
      name: "Example Editor",
      email: "e@example.test",
      emailVerified: true,
      role: "editor",
    });
    await add(people(2));
    const { step } = fakeStep();
    await runSendInvites(testEnv, { ownerId }, step, (actor, limit) => batch(actor, limit));
    expect(sentMail()).toHaveLength(0);
    expect((await readInviteRun(db(), owner)).last).toMatchObject({
      sent: 0,
      problem: "Only the owner can send these emails.",
    });
  });

  it("stops when a part sends nobody, and after the most parts a run may have", async () => {
    await db().insert(user).values({
      id: ownerId,
      name: "Example Owner",
      email: "owner@example.test",
      emailVerified: true,
      role: "owner",
    });
    let calls = 0;
    const { step } = fakeStep();
    await runSendInvites(testEnv, { ownerId }, step, async () => {
      calls += 1;
      return { ok: true, sent: 0, failed: 0, waiting: 5, problem: null };
    });
    expect(calls).toBe(1);
    calls = 0;
    await runSendInvites(testEnv, { ownerId }, step, async () => {
      calls += 1;
      return { ok: true, sent: 1, failed: 0, waiting: 5, problem: null };
    });
    expect(calls).toBe(MAX_STEPS);
    expect((await readInviteRun(db(), owner)).last?.sent).toBe(MAX_STEPS);
  });
});

describe("startInvitesWorkflow", () => {
  it("starts one run named by the time, and says false when it cannot", async () => {
    const seen: { id: string; params: { ownerId: string } }[] = [];
    const ok = await startInvitesWorkflow(
      () => ({ exports: { SendInvites: { create: async (o) => void seen.push(o) } } }),
      { ownerId },
      new Date("2026-12-26T10:00:00Z"),
    );
    expect(ok).toBe(true);
    expect(seen).toEqual([
      { id: `invites-${new Date("2026-12-26T10:00:00Z").getTime()}`, params: { ownerId } },
    ]);
    expect(await startInvitesWorkflow(() => ({}), { ownerId })).toBe(false);
    expect(
      await startInvitesWorkflow(
        () => {
          throw new Error("no context");
        },
        { ownerId },
      ),
    ).toBe(false);
  });
});

describe("POST /api/v1/invites/run", () => {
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
  const starts: { ownerId: string }[] = [];
  const run = (
    headers: Record<string, string>,
    start: (p: { ownerId: string }) => Promise<boolean> = async (p) => {
      starts.push(p);
      return true;
    },
  ) =>
    createApp({ startInvites: start }).request(
      `${BASE_URL}/api/v1/invites/run`,
      {
        method: "POST",
        headers: { ...headers, origin: BASE_URL, "content-type": "application/json" },
        body: "{}",
      },
      testEnv,
    );
  const status = async (cookie: string) =>
    (await (
      await createApp().request(
        `${BASE_URL}/api/v1/invites`,
        { headers: { cookie, origin: BASE_URL } },
        testEnv,
      )
    ).json()) as { data: { waiting: number; live: number; run: { state: string; last: unknown } } };

  beforeEach(() => {
    starts.length = 0;
  });

  it("starts the run, answers 202, and shows it running", async () => {
    await saveAddress();
    await add(people(3));
    const cookie = await signIn("owner@example.test", "owner");
    const res = await run({ cookie });
    expect(res.status).toBe(202);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({ data: { started: true, waiting: 3, running: true } });
    expect(starts).toHaveLength(1);
    expect(starts[0]?.ownerId).toMatch(/^usr_/);
    expect(sentMail()).toHaveLength(0);
    expect((await status(cookie)).data.run.state).toBe("running");
    // A second press while it runs starts nothing.
    const again = await run({ cookie });
    expect(await again.json()).toEqual({ data: { started: false, waiting: 3, running: true } });
    expect(starts).toHaveLength(1);
  });

  it("starts nothing when nobody is waiting", async () => {
    await saveAddress();
    const cookie = await signIn("owner@example.test", "owner");
    expect(await (await run({ cookie })).json()).toEqual({
      data: { started: false, waiting: 0, running: false },
    });
    expect(starts).toHaveLength(0);
  });

  it("needs a postal address first, and starts nothing", async () => {
    await add(people(2));
    const cookie = await signIn("owner@example.test", "owner");
    const res = await run({ cookie });
    expect(res.status).toBe(409);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe("conflict");
    expect(starts).toHaveLength(0);
    expect((await status(cookie)).data.run.state).toBe("idle");
  });

  it("says so and goes back to idle when the run could not start", async () => {
    await saveAddress();
    await add(people(2));
    const cookie = await signIn("owner@example.test", "owner");
    const res = await run({ cookie }, async () => false);
    expect(res.status).toBe(503);
    const after = await status(cookie);
    expect(after.data.run.state).toBe("idle");
    expect(after.data.run.last).toMatchObject({
      problem: "The sending could not start. Try again.",
    });
  });

  it("is for the owner only", async () => {
    await saveAddress();
    await add(people(2));
    expect((await run({})).status).toBe(401);
    const editorCookie = await signIn("editor@example.test", "editor");
    expect((await run({ cookie: editorCookie })).status).toBe(403);
    expect(starts).toHaveLength(0);
    const log = await db()
      .select()
      .from(activityEntries)
      .where(eq(activityEntries.action, "subscribers.invites_started"));
    expect(log).toHaveLength(0);
    expect((await db().select().from(subscribers)).every((row) => row.tokenHash === null)).toBe(
      true,
    );
  });
});
