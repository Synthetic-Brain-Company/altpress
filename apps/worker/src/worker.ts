import { publishDue } from "@altpress/core";
import { createDb } from "@altpress/db";
import { handle } from "@astrojs/cloudflare/handler";
import { createApp } from "./app";

export { PublishWorkflow } from "./publish-workflow";
export { ResendGate } from "./resend-gate";

const app = createApp();

/**
 * The one entry file. /api, /auth and /mcp go to Hono. Everything else goes to Astro.
 * Durable Object classes, the queue consumer and the cron handler are exported from here too, as they are added.
 */
export default {
  fetch(request, env, ctx) {
    const { pathname } = new URL(request.url);
    if (pathname.startsWith("/api/") || pathname.startsWith("/auth/") || pathname === "/mcp") {
      return app.fetch(request, env, ctx);
    }
    return handle(request, env, ctx);
  },

  /** The 5-minute clock: publishes any scheduled post whose time has passed and whose Workflow missed it. */
  async scheduled(_controller, env) {
    await publishDue(createDb(env.DB));
  },
} satisfies ExportedHandler<Env>;
