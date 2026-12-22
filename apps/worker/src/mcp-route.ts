import { type Actor, authenticateAgentKey } from "@altpress/core";
import { createKeyRing } from "@altpress/crypto";
import { createDb, type Db } from "@altpress/db";
import { createAltPressServer } from "@altpress/mcp";
import { createMcpHandler } from "agents/mcp/server";
import type { Context } from "hono";
import { bearerSecret } from "./owner-guard";

/**
 * The answer for no key, a wrong key, a revoked key and an ended key. They are all the same, so a
 * caller cannot tell which it was. The `resource_metadata` address is where an MCP client that
 * speaks OAuth (Claude, ChatGPT) finds out how to sign in.
 */
export function notSignedIn(siteUrl: string): Response {
  const challenge = ['Bearer realm="altpress"'];
  try {
    const url = new URL(siteUrl);
    challenge.push(`resource_metadata="${url.origin}/.well-known/oauth-protected-resource/mcp"`);
  } catch {
    // No usable site address: send the plain challenge.
  }
  return Response.json(
    {
      error: {
        code: "not_signed_in",
        message: "Send an agent key as Authorization: Bearer ap_… to use this server.",
        field: null,
      },
    },
    { status: 401, headers: { "www-authenticate": challenge.join(", ") } },
  );
}

/**
 * Runs the MCP server for one request, as `actor`. Both ways of signing in end here: an agent key
 * and a connected app (OAuth). The actor's scopes decide what each tool may do, and
 * `packages/core` checks them on every call.
 */
export function serveMcp(
  request: Request,
  env: Env,
  ctx: ExecutionContext,
  db: Db,
  actor: Actor,
): Promise<Response> {
  // The Host header must match this site (it stops a page in a browser from using the key's
  // server through a rebinding trick). The address comes from SITE_URL, never from the request.
  let hostname: string | undefined;
  try {
    hostname = new URL(env.SITE_URL).hostname;
  } catch {
    hostname = undefined;
  }
  const handler = createMcpHandler(
    () =>
      createAltPressServer(db, actor, () => createKeyRing([{ version: 1, key: env.MASTER_KEY }])),
    {
      route: "/mcp",
      corsOptions: false,
      allowedHostnames: hostname ? [hostname] : undefined,
    },
  );
  return handler(request, env, ctx);
}

/**
 * `/mcp` for an agent key (`Authorization: Bearer ap_…`). A cookie is never used here. A request
 * with no key gets the same `401` as a wrong key. Connected apps (OAuth tokens) do not come here:
 * the OAuth provider checks their token first (`oauth.ts`).
 */
export function mcpRoute() {
  return async (c: Context<{ Bindings: Env }>) => {
    const db = createDb(c.env.DB);
    const secret = bearerSecret(c.req.header("authorization"));
    const actor = secret === null ? null : await authenticateAgentKey(db, secret);
    if (!actor) return notSignedIn(c.env.SITE_URL);
    return serveMcp(c.req.raw, c.env, c.executionCtx as unknown as ExecutionContext, db, actor);
  };
}
