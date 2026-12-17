import { handle } from "@astrojs/cloudflare/handler";
import { createApp } from "./app";

export { ResendGate } from "./resend-gate";

const app = createApp();

/**
 * The one entry file. /api and /auth go to Hono. Everything else goes to Astro.
 * Durable Object classes, the queue consumer and the cron handler are exported from here too, as they are added.
 */
export default {
  fetch(request, env, ctx) {
    const { pathname } = new URL(request.url);
    if (pathname.startsWith("/api/") || pathname.startsWith("/auth/")) {
      return app.fetch(request, env, ctx);
    }
    return handle(request, env, ctx);
  },
} satisfies ExportedHandler<Env>;
