import { createDb } from "@altpress/db";
import { handle } from "@astrojs/cloudflare/handler";
import { createApp } from "./app";
import { runClock } from "./clock";
import { withEdgeCache } from "./edge-cache";
import { withSamples } from "./first-run";
import { withOAuth } from "./oauth";
import { withOldLinks } from "./old-links";
import { gateFetch } from "./resend-gate";
import { limitSearch } from "./search-limit";
import { startStaleSends } from "./send-start";
import { syncSubscribers } from "./subscriber-sync";

export { SendInvites } from "./invites-workflow";
export { PublishWorkflow } from "./publish-workflow";
export { ResendGate } from "./resend-gate";
export { SendLock } from "./send-lock";
export { SendIssue } from "./send-workflow";

const app = createApp();

/** Reader pages (Astro) come from the edge cache when they can. The dashboard page is never cached. */
const cachedPages = withOldLinks(withEdgeCache((request, env, ctx) => handle(request, env, ctx)));

/** Everything the OAuth provider does not answer itself: /api, /auth, /authorize, /media and /mcp go to Hono, the rest to Astro. */
const routes = async (request: Request, env: Env, ctx: ExecutionContext) => {
  const { pathname } = new URL(request.url);
  if (pathname === "/search") {
    const tooMany = await limitSearch(request, env);
    if (tooMany) return tooMany;
  }
  if (
    pathname.startsWith("/api/") ||
    pathname.startsWith("/auth/") ||
    pathname === "/authorize" ||
    (pathname === "/subscribe" && request.method === "POST") ||
    pathname.startsWith("/confirm/") ||
    pathname.startsWith("/webhooks/") ||
    pathname.startsWith("/e/c/") ||
    pathname === "/preferences" ||
    pathname.startsWith("/preferences/") ||
    pathname.startsWith("/unsubscribe/") ||
    pathname.startsWith("/media/") ||
    pathname === "/mcp"
  ) {
    return app.fetch(request, env, ctx);
  }
  return cachedPages(request, env, ctx);
};

const front = withOAuth(withSamples(routes), app);

/**
 * The one entry file. The OAuth provider is in front (discovery, token and register addresses, and
 * the check of OAuth tokens on /mcp). Durable Object classes, the queue consumer and the cron
 * handler are exported from here too, as they are added.
 */
export default {
  fetch: front,

  /** The 5-minute clock: publishes scheduled posts that are due, then removes posts that were 30 days in the trash. */
  async scheduled(_controller, env, ctx) {
    await runClock(createDb(env.DB), new Date(), env.BUCKET);
    // An issue that was queued but never got a send run (the start failed). One run for each issue.
    await startStaleSends(createDb(env.DB), () => ctx);
    // Makes a Resend contact for readers who confirmed while Resend was not ready (D-074).
    await syncSubscribers(env, { fetchFn: gateFetch(ctx.exports.ResendGate.getByName("resend")) });
  },
} satisfies ExportedHandler<Env>;
