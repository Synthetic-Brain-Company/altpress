import { type Auth, actorFromSession, createAuth } from "@altpress/auth";
import type { Actor } from "@altpress/core";
import { createDb } from "@altpress/db";
import type { MiddlewareHandler } from "hono";
import { emailFor } from "./email";

/** What a route that only the owner may call sees: the Worker bindings and the signed-in owner. */
export type OwnerEnvironment = { Bindings: Env; Variables: { actor: Actor } };

function refusal(code: string, message: string) {
  return { error: { code, message, field: null } };
}

/**
 * The start of every owner-only route: a signed-in session (never an agent key), the owner role,
 * and a JSON body on writes. The role check is repeated in packages/core, which has the last word.
 */
export function ownerGuard(): MiddlewareHandler<OwnerEnvironment> {
  return async (c, next) => {
    let actor: Actor | null = null;
    if (c.env.SITE_URL && c.env.BETTER_AUTH_SECRET && c.env.MASTER_KEY) {
      const auth: Auth = createAuth({
        db: createDb(c.env.DB),
        email: emailFor(c.env),
        secret: c.env.BETTER_AUTH_SECRET,
        baseURL: c.env.SITE_URL,
      });
      actor = actorFromSession(await auth.api.getSession({ headers: c.req.raw.headers }));
    }
    if (!actor) return c.json(refusal("not_signed_in", "Sign in to use settings."), 401);
    if (actor.type !== "user" || actor.role !== "owner") {
      return c.json(refusal("not_allowed", "Only the owner can change settings."), 403);
    }
    const hasBody = ["POST", "PUT", "PATCH"].includes(c.req.method);
    if (hasBody && !c.req.header("content-type")?.startsWith("application/json")) {
      return c.json(refusal("invalid_input", "Send the body as JSON."), 400);
    }
    c.set("actor", actor);
    await next();
  };
}
