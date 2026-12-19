import { env } from "cloudflare:test";
import { createAuth } from "@altpress/auth";
import { revokeAgentKey } from "@altpress/core";
import { agentKeys, createDb, posts, user } from "@altpress/db";
import { createTestOutbox } from "@altpress/email";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { withOAuth } from "../src/oauth";
import { resetDatabase } from "./migrate";

const BASE_URL = "http://localhost:8787";
const AUTH_SECRET = "made-up-test-secret-that-is-long-enough-123456";
const MASTER_KEY = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
// The OAuth library keeps its data in OAUTH_KV. The tests use the KV binding the pool provides.
const testEnv = {
  ...env,
  OAUTH_KV: env.KV,
  SITE_URL: BASE_URL,
  BETTER_AUTH_SECRET: AUTH_SECRET,
  MASTER_KEY,
} as unknown as Env;
const ctx = { waitUntil() {}, passThroughOnException() {} } as unknown as ExecutionContext;
const REDIRECT = "https://client.example/callback";
const db = () => createDb(env.DB);

const app = createApp();
const front = withOAuth((request, e, c) => app.fetch(request, e, c), app);
const send = (path: string, init: RequestInit = {}) =>
  front(new Request(`${BASE_URL}${path}`, init), testEnv, ctx);

beforeEach(async () => {
  await resetDatabase();
  const keys = await env.KV.list();
  for (const key of keys.keys) await env.KV.delete(key.name);
});

async function signIn(email: string, role: "owner" | "editor") {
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

const cookiesOf = (res: Response) =>
  res.headers
    .getSetCookie()
    .map((line) => line.split(";")[0])
    .join("; ");

async function register(name = "Claude") {
  const res = await send("/oauth/register", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      client_name: name,
      redirect_uris: [REDIRECT],
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
    }),
  });
  expect(res.status).toBe(201);
  return ((await res.json()) as { client_id: string }).client_id;
}

async function challengeFor(verifier: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  return btoa(String.fromCharCode(...new Uint8Array(digest)))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

const VERIFIER = "a-made-up-code-verifier-that-is-long-enough-for-pkce-0123456789";

async function authorizeUrl(clientId: string, scope = "posts:read drafts:write") {
  const params = new URLSearchParams({
    response_type: "code",
    client_id: clientId,
    redirect_uri: REDIRECT,
    scope,
    state: "state-1",
    code_challenge: await challengeFor(VERIFIER),
    code_challenge_method: "S256",
    resource: `${BASE_URL}/mcp`,
  });
  return `/authorize?${params}`;
}

/** Opens the consent page as the owner. Returns the page text, its handle and the cookies to send back. */
async function openConsent(clientId: string, session: string, scope?: string) {
  const res = await send(await authorizeUrl(clientId, scope), { headers: { cookie: session } });
  const html = await res.text();
  const handle = html.match(/name="handle" value="([^"]+)"/)?.[1] ?? "";
  return { res, html, handle, cookie: `${session}; ${cookiesOf(res)}` };
}

function decide(handle: string, cookie: string, decision: string, scopes: string[]) {
  const form = new URLSearchParams({ handle, decision });
  for (const scope of scopes) form.append("scope", scope);
  return send("/authorize", {
    method: "POST",
    headers: { cookie, "content-type": "application/x-www-form-urlencoded" },
    body: form,
  });
}

/** The whole walk: register, open the page, allow, swap the code for a token. */
async function connect(session: string, scopes = ["posts:read", "drafts:write"]) {
  const clientId = await register();
  const consent = await openConsent(clientId, session, scopes.join(" "));
  const allowed = await decide(consent.handle, consent.cookie, "approve", scopes);
  expect(allowed.status).toBe(302);
  const back = new URL(allowed.headers.get("location") ?? "");
  const code = back.searchParams.get("code") ?? "";
  expect(code).not.toBe("");
  const token = await send("/oauth/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: REDIRECT,
      client_id: clientId,
      code_verifier: VERIFIER,
      resource: `${BASE_URL}/mcp`,
    }),
  });
  const body = (await token.json()) as { access_token?: string; refresh_token?: string };
  expect(token.status).toBe(200);
  return { accessToken: body.access_token ?? "", refreshToken: body.refresh_token ?? "", clientId };
}

async function rpc(bearer: string | null, method: string, params?: unknown) {
  const headers: Record<string, string> = {
    "content-type": "application/json",
    accept: "application/json, text/event-stream",
    host: "localhost:8787",
  };
  if (bearer) headers.authorization = `Bearer ${bearer}`;
  const res = await send("/mcp", {
    method: "POST",
    headers,
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  const text = await res.text();
  const data = text.match(/data: (.*)/)?.[1] ?? text;
  let json: Record<string, unknown> = {};
  try {
    json = JSON.parse(data);
  } catch {
    // A non-JSON body (an error page) leaves json empty.
  }
  return { status: res.status, json, headers: res.headers };
}

describe("discovery", () => {
  it("tells a client where to sign in", async () => {
    const meta = await send("/.well-known/oauth-authorization-server");
    expect(meta.status).toBe(200);
    const doc = (await meta.json()) as Record<string, unknown>;
    expect(doc.authorization_endpoint).toBe(`${BASE_URL}/authorize`);
    expect(doc.token_endpoint).toBe(`${BASE_URL}/oauth/token`);
    expect(doc.scopes_supported).toEqual([
      "posts:read",
      "drafts:write",
      "publish:request",
      "approvals:read",
      "media:write",
    ]);
    const resource = await send("/.well-known/oauth-protected-resource/mcp");
    expect(resource.status).toBe(200);
    expect(await resource.json()).toMatchObject({ resource: `${BASE_URL}/mcp` });
  });

  it("points a client with no key to the discovery address", async () => {
    const reply = await rpc(null, "tools/list");
    expect(reply.status).toBe(401);
    expect(reply.json).toMatchObject({ error: { code: "not_signed_in" } });
    expect(reply.headers.get("www-authenticate")).toContain(
      `resource_metadata="${BASE_URL}/.well-known/oauth-protected-resource/mcp"`,
    );
  });

  it("never offers a scope that sends or deletes", async () => {
    const doc = (await (await send("/.well-known/oauth-authorization-server")).json()) as {
      scopes_supported: string[];
    };
    for (const scope of doc.scopes_supported) expect(scope).not.toMatch(/send|delete|publish$/);
  });
});

describe("the consent page", () => {
  it("asks a person who is not signed in to sign in first, and keeps no request", async () => {
    const clientId = await register();
    const res = await send(await authorizeUrl(clientId));
    expect(res.status).toBe(401);
    expect(await res.text()).toContain("Sign in to AltPress first");
  });

  it("refuses an editor", async () => {
    const session = await signIn("editor@example.com", "editor");
    const clientId = await register();
    const res = await send(await authorizeUrl(clientId), { headers: { cookie: session } });
    expect(res.status).toBe(403);
    expect(await res.text()).toContain("Only the owner");
  });

  it("shows the app, where access goes, and the powers, and cannot be framed", async () => {
    const session = await signIn("owner@example.com", "owner");
    const clientId = await register("Claude");
    const consent = await openConsent(clientId, session);
    expect(consent.res.status).toBe(200);
    expect(consent.html).toContain("Claude");
    expect(consent.html).toContain("client.example");
    expect(consent.html).toContain("Read your posts");
    expect(consent.html).toContain("Allow Claude");
    expect(consent.res.headers.get("x-frame-options")).toBe("DENY");
    expect(consent.res.headers.get("content-security-policy")).toContain("frame-ancestors 'none'");
    expect(consent.res.headers.get("content-security-policy")).not.toContain("script-src");
  });

  it("shows an app name full of markup as words", async () => {
    const session = await signIn("owner@example.com", "owner");
    const clientId = await register('<script>alert("x")</script>');
    const consent = await openConsent(clientId, session);
    expect(consent.html).not.toContain("<script>");
    expect(consent.html).toContain("&#60;script&#62;");
  });

  it("only offers powers the tools use", async () => {
    const session = await signIn("owner@example.com", "owner");
    const clientId = await register();
    const consent = await openConsent(clientId, session, "posts:read send:request");
    expect(consent.html).toContain('value="posts:read"');
    expect(consent.html).not.toContain("send:request");
  });
});

describe("connecting an app", () => {
  it("gives the app a token that works on /mcp, as an agent key the owner can see", async () => {
    const session = await signIn("owner@example.com", "owner");
    const { accessToken } = await connect(session);
    const list = await rpc(accessToken, "tools/list");
    expect(list.status).toBe(200);
    const made = await rpc(accessToken, "tools/call", {
      name: "create_draft",
      arguments: { title: "From Claude", text: "Hello" },
    });
    expect(JSON.stringify(made.json)).toContain("From Claude");
    const [post] = await db().select().from(posts);
    expect(post?.status).toBe("draft");
    expect(post?.createdByType).toBe("agent_key");
    const keys = await db().select().from(agentKeys);
    expect(keys).toHaveLength(1);
    expect(keys[0]?.name).toBe("Claude (connected app)");
  });

  it("gives only the powers the owner left ticked", async () => {
    const session = await signIn("owner@example.com", "owner");
    const { accessToken } = await connect(session, ["posts:read"]);
    const refused = await rpc(accessToken, "tools/call", {
      name: "create_draft",
      arguments: { title: "Nope" },
    });
    expect(JSON.stringify(refused.json)).toContain("isError");
    expect(await db().select().from(posts)).toHaveLength(0);
    const [key] = await db().select().from(agentKeys);
    expect(JSON.parse(String(key?.scopes))).toEqual(["posts:read"]);
  });

  it("cannot publish: a connected app only asks", async () => {
    const session = await signIn("owner@example.com", "owner");
    const { accessToken } = await connect(session, [
      "posts:read",
      "drafts:write",
      "publish:request",
    ]);
    const made = await rpc(accessToken, "tools/call", {
      name: "create_draft",
      arguments: { title: "T" },
    });
    const id = JSON.stringify(made.json).match(/pst_[0-9A-Za-z]{24}/)?.[0] ?? "";
    const asked = await rpc(accessToken, "tools/call", {
      name: "request_publish",
      arguments: { id },
    });
    expect(JSON.stringify(asked.json)).toContain("waiting_for_owner");
    const [post] = await db().select().from(posts);
    expect(post?.status).toBe("draft");
  });

  it("ends the connection the moment the owner revokes the key", async () => {
    const session = await signIn("owner@example.com", "owner");
    const { accessToken } = await connect(session);
    expect((await rpc(accessToken, "tools/list")).status).toBe(200);
    const [key] = await db().select().from(agentKeys);
    await revokeAgentKey(db(), { type: "user", id: "usr_0", role: "owner" }, key?.id ?? "");
    const after = await rpc(accessToken, "tools/list");
    expect(after.status).toBe(401);
  });

  it("makes no key and sends back access_denied when the owner cancels", async () => {
    const session = await signIn("owner@example.com", "owner");
    const clientId = await register();
    const consent = await openConsent(clientId, session);
    const denied = await decide(consent.handle, consent.cookie, "deny", []);
    expect(denied.status).toBe(302);
    const back = new URL(denied.headers.get("location") ?? "");
    expect(back.searchParams.get("error")).toBe("access_denied");
    expect(back.searchParams.get("code")).toBeNull();
    expect(await db().select().from(agentKeys)).toHaveLength(0);
  });

  it("makes no key when no power is ticked", async () => {
    const session = await signIn("owner@example.com", "owner");
    const clientId = await register();
    const consent = await openConsent(clientId, session);
    const res = await decide(consent.handle, consent.cookie, "approve", []);
    expect(res.status).toBe(400);
    expect(await db().select().from(agentKeys)).toHaveLength(0);
  });

  it("does not take the answer from a person who is not signed in", async () => {
    const session = await signIn("owner@example.com", "owner");
    const clientId = await register();
    const consent = await openConsent(clientId, session);
    const stranger = await decide(consent.handle, cookiesOf(consent.res), "approve", [
      "posts:read",
    ]);
    expect(stranger.status).toBe(401);
    expect(await db().select().from(agentKeys)).toHaveLength(0);
  });

  it("does not take an answer for a page opened in another browser", async () => {
    const session = await signIn("owner@example.com", "owner");
    const clientId = await register();
    const consent = await openConsent(clientId, session);
    const res = await decide(consent.handle, session, "approve", ["posts:read"]);
    expect(res.status).toBe(400);
    expect(await db().select().from(agentKeys)).toHaveLength(0);
  });

  it("does not accept a made-up token", async () => {
    const reply = await rpc("usr_0:grant:secret", "tools/list");
    expect(reply.status).toBe(401);
  });
});

describe("agent keys still work in front of the provider", () => {
  it("lets an ap_ key through to the key route", async () => {
    const { createAgentKey } = await import("@altpress/core");
    const made = await createAgentKey(
      db(),
      { type: "user", id: "usr_0", role: "owner" },
      { name: "k", scopes: ["posts:read"] },
    );
    const reply = await rpc(made.secret, "tools/list");
    expect(reply.status).toBe(200);
  });

  it("answers a wrong ap_ key as before", async () => {
    const reply = await rpc("ap_notarealkey", "tools/list");
    expect(reply.status).toBe(401);
    expect(reply.json).toMatchObject({ error: { code: "not_signed_in" } });
  });
});
