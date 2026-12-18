import { env } from "cloudflare:test";
import { createAuth } from "@altpress/auth";
import {
  type Actor,
  addTeamMember,
  changeTeamRole,
  createAgentKey,
  createDraft,
  getPublishedPost,
  listTeam,
  publishPost,
  removeTeamMember,
  updatePost,
} from "@altpress/core";
import { activityEntries, createDb, eq, session, user } from "@altpress/db";
import { createTestOutbox } from "@altpress/email";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { resetDatabase } from "./migrate";

const BASE_URL = "http://localhost:8787";
const AUTH_SECRET = "made-up-test-secret-that-is-long-enough-123456";
const MASTER_KEY = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
const testEnv = { ...env, SITE_URL: BASE_URL, BETTER_AUTH_SECRET: AUTH_SECRET, MASTER_KEY };
const db = () => createDb(env.DB);
const owner: Actor = { type: "user", id: "usr_00000000000000000000000a", role: "owner" };

beforeEach(resetDatabase);

async function signIn(email: string, role: "owner" | "editor" | "author" | "reader") {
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

type Who = { cookie?: string; bearer?: string };

async function call(method: string, path: string, who: Who, body?: unknown) {
  const headers: Record<string, string> = {};
  if (who.cookie) headers.cookie = who.cookie;
  if (who.bearer) headers.authorization = `Bearer ${who.bearer}`;
  if (body !== undefined) headers["content-type"] = "application/json";
  return createApp().request(
    `${BASE_URL}/api/v1${path}`,
    { method, headers, body: body === undefined ? undefined : JSON.stringify(body) },
    testEnv,
  );
}

interface Member {
  id: string;
  name: string;
  email: string;
  role: string;
  createdAt: string;
}

async function team(who: Who) {
  const res = await call("GET", "/team", who);
  expect(res.status).toBe(200);
  return (await res.json()) as { data: Member[]; roles: string[] };
}

async function add(who: Who, body: unknown) {
  return call("POST", "/team", who, body);
}

const person = { name: "Asha Rao", email: "asha@example.com", role: "editor" };

describe("the team list", () => {
  it("shows the Owner first, then the rest by name, with emails, and never a reader", async () => {
    const who = { cookie: await signIn("owner@example.com", "owner") };
    await db().insert(user).values({ name: "Zed", email: "zed@example.com", role: "author" });
    await db().insert(user).values({ name: "Bea", email: "bea@example.com", role: "editor" });
    await db().insert(user).values({ name: "Reader", email: "reader@example.com", role: "reader" });
    const res = await call("GET", "/team", who);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = (await res.json()) as { data: Member[]; roles: string[] };
    expect(body.data.map((m) => [m.name, m.role, m.email])).toEqual([
      ["Example Person", "owner", "owner@example.com"],
      ["Bea", "editor", "bea@example.com"],
      ["Zed", "author", "zed@example.com"],
    ]);
    expect(body.roles).toEqual(["editor", "author"]);
  });

  it("is for the Owner only: not an Editor, an Author, a reader, a key or a stranger", async () => {
    const ownerWho = { cookie: await signIn("owner@example.com", "owner") };
    const other = await add(ownerWho, {
      name: "Target",
      email: "target@example.com",
      role: "author",
    });
    const target = (await other.json()) as Member;
    const key = await createAgentKey(db(), owner, {
      name: "Everything",
      scopes: ["posts:read", "drafts:write", "media:write"],
    });
    const callers: [string, Who, number][] = [
      ["editor", { cookie: await signIn("editor@example.com", "editor") }, 403],
      ["author", { cookie: await signIn("author@example.com", "author") }, 403],
      ["reader", { cookie: await signIn("reader@example.com", "reader") }, 403],
      ["key", { bearer: key.secret }, 401],
      ["stranger", {}, 401],
    ];
    for (const [label, who, status] of callers) {
      expect((await call("GET", "/team", who)).status, `list ${label}`).toBe(status);
      expect(
        (await add(who, { ...person, email: `${label}@example.com` })).status,
        `add ${label}`,
      ).toBe(status);
      expect(
        (await call("PATCH", `/team/${target.id}`, who, { role: "editor" })).status,
        `change ${label}`,
      ).toBe(status);
      expect((await call("DELETE", `/team/${target.id}`, who)).status, `remove ${label}`).toBe(
        status,
      );
    }
    // Nothing changed.
    const rows = await db().select().from(user).where(eq(user.id, target.id));
    expect(rows[0]?.role).toBe("author");
    expect(await db().select().from(user).where(eq(user.email, "label@example.com"))).toHaveLength(
      0,
    );
  });
});

describe("adding a person", () => {
  it("makes the person with the role, cleans the email, and lets them ask for a sign-in link", async () => {
    const who = { cookie: await signIn("owner@example.com", "owner") };
    const res = await add(who, {
      name: "  Asha   Rao ",
      email: "  Asha@Example.COM ",
      role: "editor",
    });
    expect(res.status).toBe(201);
    const made = (await res.json()) as Member;
    expect(made).toMatchObject({ name: "Asha Rao", email: "asha@example.com", role: "editor" });
    expect(made.id).toMatch(/^usr_[0-9A-Za-z]{24}$/);
    const [row] = await db().select().from(user).where(eq(user.id, made.id));
    expect(row?.emailVerified).toBe(false);

    // The magic link works for this address, and only because the account now exists.
    const outbox = createTestOutbox({ ENV: "test" });
    const auth = createAuth({ db: db(), email: outbox, secret: AUTH_SECRET, baseURL: BASE_URL });
    const headers = new Headers({ origin: BASE_URL, host: "localhost:8787" });
    await auth.api.signInMagicLink({ body: { email: "asha@example.com" }, headers });
    expect(outbox.messages.at(-1)?.to).toBe("asha@example.com");
    expect((await team(who)).data.map((m) => m.email)).toContain("asha@example.com");
  });

  it("writes one activity entry with the role and no email address", async () => {
    const who = { cookie: await signIn("owner@example.com", "owner") };
    const made = (await (await add(who, person)).json()) as Member;
    const entries = await db()
      .select()
      .from(activityEntries)
      .where(eq(activityEntries.action, "team.added"));
    expect(entries).toHaveLength(1);
    expect(entries[0]?.targetId).toBe(made.id);
    expect(JSON.parse(entries[0]?.details ?? "{}")).toEqual({ role: "editor" });
    const everything = JSON.stringify(await db().select().from(activityEntries));
    expect(everything).not.toContain("asha@example.com");
    expect(everything).not.toContain("Asha");
  });

  it("refuses bad values and changes nothing", async () => {
    const who = { cookie: await signIn("owner@example.com", "owner") };
    const bad: unknown[] = [
      {},
      { ...person, name: "" },
      { ...person, name: "   " },
      { ...person, name: "x".repeat(101) },
      { ...person, name: "Bell\u0007" },
      { ...person, email: "" },
      { ...person, email: "not-an-email" },
      { ...person, email: "a@b" },
      { ...person, email: "a b@example.com" },
      { ...person, email: `${"a".repeat(250)}@example.com` },
      { ...person, role: "owner" },
      { ...person, role: "reader" },
      { ...person, role: "" },
      { ...person, role: 5 },
      { ...person, extra: 1 },
    ];
    for (const body of bad) {
      expect((await add(who, body)).status, JSON.stringify(body)).toBe(400);
    }
    expect((await team(who)).data).toHaveLength(1);
    const field = (await (await add(who, { ...person, role: "owner" })).json()) as {
      error: { code: string; field: string };
    };
    expect(field.error).toMatchObject({ code: "invalid_input", field: "role" });
  });

  it("refuses someone who is on the team already, by any spelling of the address", async () => {
    const who = { cookie: await signIn("owner@example.com", "owner") };
    expect((await add(who, person)).status).toBe(201);
    for (const email of ["asha@example.com", "ASHA@example.com", " Asha@Example.com "]) {
      const res = await add(who, { ...person, email, role: "author" });
      expect(res.status, email).toBe(409);
      expect(((await res.json()) as { error: { code: string } }).error.code).toBe("conflict");
    }
    expect((await add(who, { ...person, email: "owner@example.com" })).status).toBe(409);
    const [row] = await db().select().from(user).where(eq(user.email, "asha@example.com"));
    expect(row?.role).toBe("editor");
  });

  it("moves a known reader up to the role and keeps their account", async () => {
    const who = { cookie: await signIn("owner@example.com", "owner") };
    await db().insert(user).values({
      id: "usr_00000000000000000000000r",
      name: "Known Reader",
      email: "asha@example.com",
      role: "reader",
    });
    const res = await add(who, person);
    expect(res.status).toBe(201);
    expect(((await res.json()) as Member).id).toBe("usr_00000000000000000000000r");
    const [row] = await db().select().from(user).where(eq(user.email, "asha@example.com"));
    expect(row).toMatchObject({ role: "editor", name: "Known Reader" });
  });
});

describe("changing a role", () => {
  async function member(who: Who, role = "editor") {
    return (await (await add(who, { ...person, role })).json()) as Member;
  }

  it("moves a person between Editor and Author and writes the change in the log", async () => {
    const who = { cookie: await signIn("owner@example.com", "owner") };
    const made = await member(who);
    const res = await call("PATCH", `/team/${made.id}`, who, { role: "author" });
    expect(res.status).toBe(200);
    expect(((await res.json()) as Member).role).toBe("author");
    expect((await team(who)).data.find((m) => m.id === made.id)?.role).toBe("author");
    const entries = await db()
      .select()
      .from(activityEntries)
      .where(eq(activityEntries.action, "team.role_changed"));
    expect(entries).toHaveLength(1);
    expect(JSON.parse(entries[0]?.details ?? "{}")).toEqual({ from: "editor", to: "author" });
  });

  it("refuses the Owner, a bad role, and a person who is not on the team", async () => {
    const who = { cookie: await signIn("owner@example.com", "owner") };
    const [ownerRow] = await db().select().from(user).where(eq(user.email, "owner@example.com"));
    const ownerId = ownerRow?.id ?? "";
    const made = await member(who);
    expect((await call("PATCH", `/team/${ownerId}`, who, { role: "author" })).status).toBe(409);
    for (const role of ["owner", "reader", "", "boss", 5]) {
      expect((await call("PATCH", `/team/${made.id}`, who, { role })).status, String(role)).toBe(
        400,
      );
    }
    expect((await call("PATCH", `/team/${made.id}`, who, {})).status).toBe(400);
    expect(
      (await call("PATCH", `/team/${made.id}`, who, { role: "author", extra: 1 })).status,
    ).toBe(400);
    await db().insert(user).values({
      id: "usr_00000000000000000000000r",
      name: "R",
      email: "r@example.com",
      role: "reader",
    });
    expect(
      (await call("PATCH", "/team/usr_00000000000000000000000r", who, { role: "author" })).status,
    ).toBe(404);
    expect((await call("PATCH", "/team/usr_doesnotexist", who, { role: "author" })).status).toBe(
      404,
    );
    expect((await team(who)).data.find((m) => m.id === made.id)?.role).toBe("editor");
    expect((await db().select().from(user).where(eq(user.id, ownerId)))[0]?.role).toBe("owner");
  });
});

describe("removing a person", () => {
  it("makes them a reader, ends their sessions, and keeps their account and posts", async () => {
    const who = { cookie: await signIn("owner@example.com", "owner") };
    const writerCookie = await signIn("writer@example.com", "author");
    const [writer] = await db().select().from(user).where(eq(user.email, "writer@example.com"));
    const writerId = writer?.id ?? "";
    const writerActor: Actor = { type: "user", id: writerId, role: "author" };
    const { post } = await createDraft(db(), writerActor, { title: "Their post" });
    await updatePost(db(), writerActor, post.id, { authorId: writerId });
    await publishPost(db(), owner, post.id);
    expect(writerCookie).not.toBe("");
    expect(await db().select().from(session).where(eq(session.userId, writerId))).not.toHaveLength(
      0,
    );

    const res = await call("DELETE", `/team/${writerId}`, who);
    expect(res.status).toBe(204);
    const [after] = await db().select().from(user).where(eq(user.id, writerId));
    expect(after).toMatchObject({
      role: "reader",
      name: "Example Person",
      email: "writer@example.com",
    });
    expect(await db().select().from(session).where(eq(session.userId, writerId))).toHaveLength(0);
    // The owner's session is not touched.
    const [ownerRow] = await db().select().from(user).where(eq(user.email, "owner@example.com"));
    expect(
      await db()
        .select()
        .from(session)
        .where(eq(session.userId, ownerRow?.id ?? "")),
    ).not.toHaveLength(0);
    // Their post stays, with their name.
    expect((await getPublishedPost(db(), post.slug))?.author).toEqual({ name: "Example Person" });
    expect((await team(who)).data.map((m) => m.email)).not.toContain("writer@example.com");
    const authors = await call("GET", "/authors", who);
    expect(
      ((await authors.json()) as { data: { id: string }[] }).data.map((a) => a.id),
    ).not.toContain(writerId);
    const entries = await db()
      .select()
      .from(activityEntries)
      .where(eq(activityEntries.action, "team.removed"));
    expect(entries).toHaveLength(1);
    expect(JSON.parse(entries[0]?.details ?? "{}")).toEqual({ role: "author" });
  });

  it("refuses the Owner, and says not found for a stranger or a reader", async () => {
    const who = { cookie: await signIn("owner@example.com", "owner") };
    const [ownerRow] = await db().select().from(user).where(eq(user.email, "owner@example.com"));
    expect((await call("DELETE", `/team/${ownerRow?.id}`, who)).status).toBe(409);
    expect((await call("DELETE", "/team/usr_doesnotexist", who)).status).toBe(404);
    await db().insert(user).values({
      id: "usr_00000000000000000000000r",
      name: "R",
      email: "r@example.com",
      role: "reader",
    });
    expect((await call("DELETE", "/team/usr_00000000000000000000000r", who)).status).toBe(404);
    expect(
      (
        await db()
          .select()
          .from(user)
          .where(eq(user.id, ownerRow?.id ?? ""))
      )[0]?.role,
    ).toBe("owner");
  });

  it("lets the Owner add the same person again later", async () => {
    const who = { cookie: await signIn("owner@example.com", "owner") };
    const first = (await (await add(who, person)).json()) as Member;
    expect((await call("DELETE", `/team/${first.id}`, who)).status).toBe(204);
    const again = await add(who, { ...person, role: "author" });
    expect(again.status).toBe(201);
    expect(((await again.json()) as Member).id).toBe(first.id);
    expect((await team(who)).data.find((m) => m.id === first.id)?.role).toBe("author");
  });
});

describe("the team in packages/core, without the route", () => {
  it("lets only the Owner call every function, whatever the route does", async () => {
    const made = await addTeamMember(db(), owner, person);
    const others: [string, Actor][] = [
      ["editor", { type: "user", id: "usr_00000000000000000000000e", role: "editor" }],
      ["author", { type: "user", id: "usr_00000000000000000000000f", role: "author" }],
      ["reader", { type: "user", id: "usr_00000000000000000000000g", role: "reader" }],
      [
        "key",
        {
          type: "agent_key",
          id: "key_00000000000000000000000a",
          scopes: ["posts:read", "drafts:write"],
        },
      ],
      ["system", { type: "system" }],
    ];
    for (const [label, actor] of others) {
      const refused = { code: "not_allowed" };
      await expect(listTeam(db(), actor), label).rejects.toMatchObject(refused);
      await expect(
        addTeamMember(db(), actor, { ...person, email: "x@example.com" }),
        label,
      ).rejects.toMatchObject(refused);
      await expect(changeTeamRole(db(), actor, made.id, "author"), label).rejects.toMatchObject(
        refused,
      );
      await expect(removeTeamMember(db(), actor, made.id), label).rejects.toMatchObject(refused);
    }
    const [row] = await db().select().from(user).where(eq(user.id, made.id));
    expect(row?.role).toBe("editor");
    expect(await db().select().from(user).where(eq(user.email, "x@example.com"))).toHaveLength(0);
  });

  it("refuses the Owner as the target, even when the Owner is the caller", async () => {
    await db()
      .insert(user)
      .values({ id: owner.id, name: "Owner", email: "o@example.com", role: "owner" });
    await expect(changeTeamRole(db(), owner, owner.id, "author")).rejects.toMatchObject({
      code: "conflict",
    });
    await expect(removeTeamMember(db(), owner, owner.id)).rejects.toMatchObject({
      code: "conflict",
    });
    const [row] = await db().select().from(user).where(eq(user.id, owner.id));
    expect(row?.role).toBe("owner");
  });
});
