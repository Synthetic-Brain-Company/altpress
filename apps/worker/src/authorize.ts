import { actorFromSession, createAuth } from "@altpress/auth";
import { createAgentKey } from "@altpress/core";
import { createDb } from "@altpress/db";
import { MCP_SCOPES } from "@altpress/mcp";
import {
  AuthorizationError,
  type CimdFetchError,
  type ConsentDescription,
  type OAuthHelpers,
} from "@cloudflare/workers-oauth-provider";
import type { Context } from "hono";
import { emailFor } from "./email";

type Bindings = Env & { OAUTH_PROVIDER: OAuthHelpers };

const SCOPE_WORDS: Record<(typeof MCP_SCOPES)[number], string> = {
  "posts:read": "Read your posts",
  "drafts:write": "Write drafts. A draft is never live until you publish it.",
  "publish:request": "Ask you to publish a draft. You decide.",
  "approvals:read": "See the state of its own requests",
  "media:write": "See your picture library, to pick a cover for a draft",
};

const esc = (value: string) => value.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const STYLE = `
:root{color-scheme:light dark;--ink:#1b1b2f;--soft:#5b5b73;--bg:#f7f7fb;--card:#fff;--line:#dcdce8;--indigo:#3f37bd;--teal:#0f766e}
@media (prefers-color-scheme:dark){:root{--ink:#f1f1f8;--soft:#b4b4c8;--bg:#14141f;--card:#1d1d2b;--line:#34344a;--indigo:#8b84f5;--teal:#5eead4}}
*{box-sizing:border-box}
body{margin:0;min-height:100vh;display:grid;place-items:center;padding:24px;background:var(--bg);color:var(--ink);font:16px/1.5 Inter,system-ui,sans-serif}
main{width:100%;max-width:440px;background:var(--card);border:1px solid var(--line);border-radius:12px;padding:28px}
h1{font-size:20px;line-height:1.3;margin:0 0 12px}
p{margin:0 0 12px;color:var(--soft)}
strong{color:var(--ink)}
.agent{color:var(--teal);font-weight:600}
ul{list-style:none;margin:16px 0;padding:0}
li{padding:10px 0;border-top:1px solid var(--line)}
label{display:flex;gap:10px;align-items:flex-start;cursor:pointer}
input[type=checkbox]{margin-top:5px;width:16px;height:16px;accent-color:var(--indigo)}
.warn{border:1px solid var(--line);border-left:4px solid var(--teal);padding:10px 12px;border-radius:6px;color:var(--ink)}
.row{display:flex;gap:12px;align-items:center;flex-wrap:wrap;margin-top:20px}
button,a.button{font:inherit;font-weight:600;border-radius:8px;padding:10px 16px;cursor:pointer;text-decoration:none;display:inline-block}
button.main,a.main{background:#3f37bd;color:#fff;border:1px solid #3f37bd}
button.quiet{background:transparent;color:var(--ink);border:1px solid var(--line)}
:focus-visible{outline:3px solid var(--indigo);outline-offset:2px}
`;

function page(status: number, title: string, body: string, extra?: Headers): Response {
  const headers = new Headers(extra);
  headers.set("content-type", "text/html; charset=utf-8");
  headers.set("cache-control", "no-store");
  headers.set(
    "content-security-policy",
    "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
  );
  headers.set("x-frame-options", "DENY");
  headers.set("referrer-policy", "no-referrer");
  return new Response(
    `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(title)}</title><style>${STYLE}</style><main>${body}</main></html>`,
    { status, headers },
  );
}

function consentBody(details: ConsentDescription, handle: string, scopes: string[]): string {
  const name = esc(details.clientName);
  const who = details.clientDomain
    ? `Published by <strong>${esc(details.clientDomain)}</strong>.`
    : "This app made its own name, so AltPress cannot check it.";
  const loopback = details.redirectIsLoopback
    ? '<p class="warn"><strong>This sends access to an app on your computer.</strong> Go on only if you just started this from that app.</p>'
    : "";
  const list = scopes
    .map((scope) => {
      const words = SCOPE_WORDS[scope as keyof typeof SCOPE_WORDS] ?? scope;
      return `<li><label><input type="checkbox" name="scope" value="${esc(scope)}" checked><span>${esc(words)}</span></label></li>`;
    })
    .join("");
  return `<h1>Let <span class="agent">${name}</span> work in your AltPress?</h1>
<p>${who} Access goes to <strong>${esc(details.redirectHost)}</strong>.</p>
${loopback}
<p>This app will be able to:</p>
<form method="post">
<input type="hidden" name="handle" value="${esc(handle)}">
<ul>${list}</ul>
<p>It can never publish, send or delete on its own. You can end the connection any time in Settings, Agent keys.</p>
<div class="row"><button class="main" type="submit" name="decision" value="approve">Allow ${name}</button><button class="quiet" type="submit" name="decision" value="deny">Cancel</button></div>
</form>`;
}

/** The sign-in step of `/authorize`: a person must be signed in, and only the owner may connect an app. */
async function signedInOwner(c: Context<{ Bindings: Bindings }>) {
  if (!c.env.SITE_URL || !c.env.BETTER_AUTH_SECRET || !c.env.MASTER_KEY) return null;
  const auth = createAuth({
    db: createDb(c.env.DB),
    email: emailFor(c.env),
    secret: c.env.BETTER_AUTH_SECRET,
    baseURL: c.env.SITE_URL,
  });
  return actorFromSession(await auth.api.getSession({ headers: c.req.raw.headers }));
}

function problem(error: unknown): Response {
  if (error instanceof AuthorizationError) {
    // Never redirect from here: the page is the safe place to say what went wrong.
    return page(
      400,
      "Could not connect",
      `<h1>This link did not work</h1><p>${esc(error.description)}</p><p>Go back to the app and start the connection again.</p>`,
    );
  }
  if ((error as CimdFetchError | undefined)?.name === "CimdFetchError") {
    return page(
      400,
      "Could not connect",
      "<h1>AltPress could not check this app</h1><p>Go back to the app and try again later.</p>",
    );
  }
  throw error;
}

/**
 * `/authorize`: where Claude or ChatGPT sends the owner to connect. The OAuth library checks the
 * request and keeps it safe between the page and the answer. This page decides who may say yes
 * (only the signed-in owner) and what the app gets (a new agent key with the ticked scopes, so the
 * owner can see it in Agent keys and end it there).
 */
export function authorizeRoute() {
  return async (c: Context<{ Bindings: Bindings }>) => {
    const oauth = c.env.OAUTH_PROVIDER;
    if (!oauth) return page(404, "Not found", "<h1>Not found</h1>");
    const actor = await signedInOwner(c);
    if (actor?.type !== "user") {
      return page(
        401,
        "Sign in first",
        `<h1>Sign in to AltPress first</h1><p>Sign in as the owner, then go back to the app and connect again.</p><div class="row"><a class="button main" href="/admin/">Sign in to AltPress</a></div>`,
      );
    }
    if (actor.role !== "owner") {
      return page(
        403,
        "Only the owner",
        "<h1>Only the owner can connect an app</h1><p>Ask the owner of this site to do it.</p>",
      );
    }
    try {
      if (c.req.method === "GET") {
        const request = await oauth.parseAuthRequest(c.req.raw);
        const details = await oauth.describeConsent(request);
        const consent = await oauth.beginConsent(request);
        const wanted = request.scope.filter((s) => (MCP_SCOPES as readonly string[]).includes(s));
        const scopes = wanted.length > 0 ? wanted : [...MCP_SCOPES];
        return page(
          200,
          `Connect ${details.clientName}`,
          consentBody(details, consent.handle, scopes),
          consent.headers,
        );
      }
      const form = await c.req.raw.formData();
      const handle = String(form.get("handle") ?? "");
      if (form.get("decision") !== "approve") {
        const denied = await oauth.denyConsent(c.req.raw, handle);
        return new Response(null, { status: 302, headers: denied.headers });
      }
      const ticked = form.getAll("scope").map(String);
      const scope = MCP_SCOPES.filter((s) => ticked.includes(s));
      if (scope.length === 0) {
        return page(
          400,
          "Pick a power",
          "<h1>Pick at least one thing</h1><p>Go back to the app and connect again.</p>",
        );
      }
      const approved = await oauth.approveConsent(c.req.raw, handle, { scope });
      const details = await oauth.describeConsent(approved.request);
      const db = createDb(c.env.DB);
      // The connected app is an agent key nobody can read the secret of. Its scopes are the ticked
      // ones. Revoking it in Agent keys ends the connection at once.
      const made = await createAgentKey(db, actor, {
        name: `${details.clientName} (connected app)`.slice(0, 60),
        scopes: [...scope],
      });
      const { redirectTo } = await oauth.completeAuthorization({
        request: approved.request,
        userId: actor.id,
        metadata: { keyId: made.key.id },
        scope: [...scope],
        props: { keyId: made.key.id },
      });
      approved.headers.set("location", redirectTo);
      return new Response(null, { status: 302, headers: approved.headers });
    } catch (error) {
      return problem(error);
    }
  };
}
