import { publishDue } from "@altpress/core";
import { createDb } from "@altpress/db";
import { handle } from "@astrojs/cloudflare/handler";
import { createApp } from "./app";
import { withEdgeCache } from "./edge-cache";
import { withOAuth } from "./oauth";

export { PublishWorkflow } from "./publish-workflow";
export { ResendGate } from "./resend-gate";

const app = createApp();

/** Reader pages (Astro) come from the edge cache when they can. The dashboard page is never cached. */
const cachedPages = withEdgeCache((request, env, ctx) => handle(request, env, ctx));

/** Everything the OAuth provider does not answer itself: /api, /auth, /authorize, /media and /mcp go to Hono, the rest to Astro. */
const routes = (request: Request, env: Env, ctx: ExecutionContext) => {
  const { pathname } = new URL(request.url);
  if (
    pathname.startsWith("/api/") ||
    pathname.startsWith("/auth/") ||
    pathname === "/authorize" ||
    pathname.startsWith("/media/") ||
    pathname === "/mcp"
  ) {
    return app.fetch(request, env, ctx);
  }
  return cachedPages(request, env, ctx);
};

const front = withOAuth(routes, app);

/**
 * The one entry file. The OAuth provider is in front (discovery, token and register addresses, and
 * the check of OAuth tokens on /mcp). Durable Object classes, the queue consumer and the cron
 * handler are exported from here too, as they are added.
 */
export default {
  fetch: front,

  /** The 5-minute clock: publishes any scheduled post whose time has passed and whose Workflow missed it. */
  async scheduled(_controller, env) {
    await publishDue(createDb(env.DB));
  },
} satisfies ExportedHandler<Env>;
