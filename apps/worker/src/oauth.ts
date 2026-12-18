import { authenticateKeyId } from "@altpress/core";
import { createDb } from "@altpress/db";
import { MCP_SCOPES } from "@altpress/mcp";
import { OAuthProvider } from "@cloudflare/workers-oauth-provider";
import type { Hono } from "hono";
import { notSignedIn, serveMcp } from "./mcp-route";
import { bearerSecret } from "./owner-guard";

/** What the OAuth library keeps for a connected app: the key that was made when the owner said yes. */
interface ConnectionProps {
  keyId?: string;
}

type Fetcher = (request: Request, env: Env, ctx: ExecutionContext) => Response | Promise<Response>;

const providers = new Map<string, OAuthProvider<Env>>();

/** `/mcp` for a connected app. The key behind the grant is looked up on every call, so revoking it is final. */
const connectedApp = {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const keyId = (ctx as unknown as { props?: ConnectionProps }).props?.keyId;
    const db = createDb(env.DB);
    const actor = keyId ? await authenticateKeyId(db, keyId) : null;
    if (!actor) return notSignedIn(env.SITE_URL);
    return serveMcp(request, env, ctx, db, actor);
  },
};

function providerFor(env: Env, rest: Fetcher): OAuthProvider<Env> {
  const site = new URL(env.SITE_URL).origin;
  const cached = providers.get(site);
  if (cached) return cached;
  const made = new OAuthProvider<Env>({
    apiRoute: "/mcp",
    apiHandler: connectedApp,
    defaultHandler: { fetch: rest },
    authorizeEndpoint: "/authorize",
    tokenEndpoint: "/oauth/token",
    clientRegistrationEndpoint: "/oauth/register",
    scopesSupported: [...MCP_SCOPES],
    resourceMetadata: {
      resource: `${site}/mcp`,
      authorization_servers: [site],
      resource_name: "AltPress",
    },
  });
  providers.set(site, made);
  return made;
}

/**
 * The front door of the Worker. `/mcp` with an agent key (or no key) goes to the key route. Every
 * other request goes through the OAuth provider, which answers its own addresses (discovery, token,
 * register), checks OAuth tokens on `/mcp`, and hands everything else on to `rest`.
 */
export function withOAuth(rest: Fetcher, app: Hono<{ Bindings: Env }>): Fetcher {
  return (request, env, ctx) => {
    const { pathname } = new URL(request.url);
    if (pathname === "/mcp") {
      const secret = bearerSecret(request.headers.get("authorization") ?? undefined);
      if (secret === null || secret.startsWith("ap_")) return app.fetch(request, env, ctx);
    }
    return providerFor(env, rest).fetch(request, env, ctx);
  };
}
