import { authenticateAgentKey } from "@altpress/core";
import { createDb } from "@altpress/db";
import { createAltPressServer } from "@altpress/mcp";
import { createMcpHandler } from "agents/mcp/server";
import type { Context } from "hono";
import { bearerSecret } from "./owner-guard";

/**
 * `/mcp`: the MCP server for AI tools (Streamable HTTP, no sessions). A tool signs in with an agent
 * key (`Authorization: Bearer ap_…`). The key's scopes decide what each tool may do, and
 * `packages/core` checks them on every call. A missing, unknown, revoked or ended key gets the same
 * `401`, so a caller cannot tell which it was. A cookie is never used here.
 */
export function mcpRoute() {
  return async (c: Context<{ Bindings: Env }>) => {
    const db = createDb(c.env.DB);
    const secret = bearerSecret(c.req.header("authorization"));
    const actor = secret === null ? null : await authenticateAgentKey(db, secret);
    if (!actor) {
      return c.json(
        {
          error: {
            code: "not_signed_in",
            message: "Send an agent key as Authorization: Bearer ap_… to use this server.",
            field: null,
          },
        },
        401,
        { "www-authenticate": 'Bearer realm="altpress"' },
      );
    }
    // The Host header must match this site (it stops a page in a browser from using the key's
    // server through a rebinding trick). The address comes from SITE_URL, never from the request.
    let hostname: string | undefined;
    try {
      hostname = new URL(c.env.SITE_URL).hostname;
    } catch {
      hostname = undefined;
    }
    const handler = createMcpHandler(() => createAltPressServer(db, actor), {
      route: "/mcp",
      corsOptions: false,
      allowedHostnames: hostname ? [hostname] : undefined,
    });
    return handler(c.req.raw, c.env, c.executionCtx as unknown as ExecutionContext);
  };
}
