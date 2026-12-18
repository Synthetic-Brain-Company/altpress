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
export function ownerGuard(
  messages: { signIn: string; denied: string } = {
    signIn: "Sign in to use settings.",
    denied: "Only the owner can change settings.",
  },
): MiddlewareHandler<OwnerEnvironment> {
  return sessionGuard(["owner"], messages.signIn, messages.denied);
}

/**
 * The start of a route for staff (owner, editor or author): a signed-in session and a JSON body on
 * writes. Readers get 403. Agent keys do not use this guard yet. packages/core decides the rest.
 */
export function staffGuard(): MiddlewareHandler<OwnerEnvironment> {
  return sessionGuard(
    ["owner", "editor", "author"],
    "Sign in to use posts.",
    "Only the people who write on this site can use posts.",
  );
}

/**
 * The start of a route for the people who may decide approvals (owner or editor): a signed-in
 * session, never an agent key. packages/core has the last word.
 */
export function reviewerGuard(): MiddlewareHandler<OwnerEnvironment> {
  return sessionGuard(
    ["owner", "editor"],
    "Sign in to see approvals.",
    "Only the owner or an editor can see and decide approvals.",
  );
}

function sessionGuard(
  roles: readonly string[],
  signInMessage: string,
  deniedMessage: string,
): MiddlewareHandler<OwnerEnvironment> {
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
    if (!actor) return c.json(refusal("not_signed_in", signInMessage), 401);
    if (actor.type !== "user" || !roles.includes(actor.role)) {
      return c.json(refusal("not_allowed", deniedMessage), 403);
    }
    const hasBody = ["POST", "PUT", "PATCH"].includes(c.req.method);
    if (hasBody && !c.req.header("content-type")?.startsWith("application/json")) {
      return c.json(refusal("invalid_input", "Send the body as JSON."), 400);
    }
    c.set("actor", actor);
    await next();
  };
}
