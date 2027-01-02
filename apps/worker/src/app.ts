import { createAuth } from "@altpress/auth";
import { createDb } from "@altpress/db";
import type { ResendAdmin } from "@altpress/email";
import { Hono } from "hono";
import { activityRoutes } from "./activity-routes";
import { agentsRoutes } from "./agents-routes";
import { approvalsRoutes } from "./approvals-routes";
import { authorizeRoute } from "./authorize";
import { authorsRoutes } from "./authors-routes";
import { backupsRoutes } from "./backups-routes";
import { categoriesRoutes } from "./categories-routes";
import { clickRoutes } from "./click-routes";
import { emailFor, outboxFor } from "./email";
import { exportsRoutes } from "./exports-routes";
import { importsRoutes } from "./imports-routes";
import { invitesRoutes } from "./invites-routes";
import { issuesRoutes } from "./issues-routes";
import { keysRoutes } from "./keys-routes";
import { mcpRoute } from "./mcp-route";
import { mediaFileRoute, mediaRoutes } from "./media-routes";
import { type NewsletterRouteOptions, newsletterRoutes } from "./newsletter-routes";
import { plainPageTheme } from "./plain-page";
import { postsRoutes } from "./posts-routes";
import { preferencesRoutes } from "./preferences-routes";
import { type ResearchRouteOptions, researchRoutes } from "./research-routes";
import { gateFetch } from "./resend-gate";
import { webhookRoutes } from "./resend-webhook";
import { samplesRoutes } from "./samples-routes";
import { type SettingsRouteOptions, settingsRoutes } from "./settings-routes";
import { overSignInLimit } from "./signin-limit";
import { siteCollectRoutes, siteStatsRoutes } from "./site-stats-routes";
import { subscribeRoutes } from "./subscribe-routes";
import { subscribersRoutes } from "./subscribers-routes";
import { tagsRoutes } from "./tags-routes";
import { teamRoutes } from "./team-routes";
import { topicsRoutes } from "./topics-routes";
import { unsubscribeRoutes } from "./unsubscribe-routes";

/** The one error shape for every API route (docs/API.md > Errors). */
function error(code: string, message: string, field: string | null = null) {
  return { error: { code, message, field } };
}

/** The routes that Hono handles: /api/v1 and /auth. Everything else goes to Astro (see worker.ts). */
export function createApp(
  options: {
    settings?: SettingsRouteOptions;
    turnstileFetch?: typeof fetch;
    resendAdmin?: (apiKey: string) => ResendAdmin;
    importFetch?: typeof fetch;
    research?: ResearchRouteOptions;
    newsletter?: NewsletterRouteOptions;
    /** Starts the background run for confirmation emails. Tests give a fake. */
    startInvites?: (params: { ownerId: string }) => Promise<boolean>;
  } = {},
) {
  const app = new Hono<{ Bindings: Env }>();

  // The sign-up and email choice pages get the site theme (D-149).
  app.use("*", plainPageTheme);

  app.get("/api/v1/health", (c) => c.json({ ok: true }));

  // For the browser tests only (D-144): the sign-in and confirm emails a test site "sent". Any site
  // that is not running with ENV=test, or is reached by a name other than localhost, answers 404,
  // as if the route did not exist.
  app.get("/api/test/outbox", (c) =>
    c.env.ENV === "test" && ["localhost", "127.0.0.1"].includes(new URL(c.req.url).hostname)
      ? c.json({ messages: outboxFor(c.env).messages })
      : c.json(error("not_found", "There is no API route at this path. Check the address."), 404),
  );

  app.route(
    "/api/v1/settings",
    settingsRoutes({ turnstileFetch: options.turnstileFetch, ...options.settings }),
  );
  app.route("/api/v1/keys", keysRoutes());
  app.route("/api/v1/agents", agentsRoutes());
  app.route("/api/v1/research", researchRoutes(options.research));
  app.route("/api/v1/newsletter-drafts", newsletterRoutes(options.newsletter));
  app.route("/api/v1/exports", exportsRoutes());
  app.route("/api/v1/samples", samplesRoutes());
  app.route("/api/v1/backups", backupsRoutes());
  app.route("/api/v1/imports", importsRoutes({ fetchFn: options.importFetch }));
  app.route("/api/v1/invites", invitesRoutes({ start: options.startInvites }));
  app.route("/api/v1/activity", activityRoutes());
  app.route("/api/v1/approvals", approvalsRoutes());
  app.route("/api/v1/posts", postsRoutes());
  app.route("/api/v1/tags", tagsRoutes());
  app.route("/api/v1/categories", categoriesRoutes());
  app.route("/api/v1/team", teamRoutes());
  app.route(
    "/api/v1/subscribers",
    subscribersRoutes({ resendFetch: options.settings?.resendFetch }),
  );
  app.route("/api/v1/issues", issuesRoutes({ resendFetch: options.settings?.resendFetch }));
  app.route("/api/v1/topics", topicsRoutes({ resendFetch: options.settings?.resendFetch }));
  app.route("/api/v1/authors", authorsRoutes());
  app.route("/api/v1/media", mediaRoutes());
  app.route("/", mediaFileRoute());
  app.route(
    "/",
    subscribeRoutes({ turnstileFetch: options.turnstileFetch, resendAdmin: options.resendAdmin }),
  );
  app.route("/", webhookRoutes());
  app.route("/", clickRoutes());
  app.route("/", siteCollectRoutes());
  app.route("/api/v1/analytics", siteStatsRoutes());
  app.route("/", preferencesRoutes());
  app.route("/", unsubscribeRoutes());

  // The MCP door for agents. It signs in with an agent key only (OAuth comes later).
  app.all("/mcp", mcpRoute());
  app.on(["GET", "POST"], "/authorize", authorizeRoute());

  app.all("/api/*", (c) =>
    c.json(error("not_found", "There is no API route at this path. Check the address."), 404),
  );

  app.on(["GET", "POST"], ["/auth/*"], async (c) => {
    // Links in emails use SITE_URL. They are never built from the Host header of the request.
    const missing = (["SITE_URL", "BETTER_AUTH_SECRET"] as const).filter((name) => !c.env[name]);
    if (missing.length > 0) {
      return Response.json(
        error(
          "internal_error",
          `Sign-in is not set up. Set ${missing.join(" and ")} on this Worker.`,
        ),
        { status: 500 },
      );
    }
    // Too many sign-in emails for one address: answer as for a normal request and send nothing, so
    // nobody can tell whether an account exists (D-147).
    if (await overSignInLimit(c.req.raw, c.env)) return Response.json({ status: true });
    const auth = createAuth({
      db: createDb(c.env.DB),
      email: emailFor(
        c.env,
        c.env.ENV === "test"
          ? undefined
          : gateFetch(c.executionCtx.exports.ResendGate.getByName("resend")),
      ),
      secret: c.env.BETTER_AUTH_SECRET,
      baseURL: c.env.SITE_URL,
    });
    return auth.handler(c.req.raw);
  });

  app.onError((caught, c) => {
    // Only the kind of error is logged. Its message could hold an email address or a link.
    console.error("Unhandled error:", caught.name);
    return c.json(error("internal_error", "Something went wrong on our side. Try again."), 500);
  });

  return app;
}
