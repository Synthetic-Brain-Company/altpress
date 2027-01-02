import { type Auth, actorFromSession, createAuth } from "@altpress/auth";
import { type Actor, authenticateAgentKey } from "@altpress/core";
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
 * writes. Readers get 403. An agent key (`Authorization: Bearer ap_…`) may use it too. A key has no
 * role: packages/core checks its scopes on every call and has the last word.
 */
export function staffGuard(
  options: { upload?: boolean } = {},
): MiddlewareHandler<OwnerEnvironment> {
  return sessionGuard(
    ["owner", "editor", "author"],
    "Sign in to use posts.",
    "Only the people who write on this site can use posts.",
    ALL_METHODS,
    options.upload === true,
  );
}

/**
 * The start of a route for the people who may decide approvals (owner or editor): a signed-in
 * session. A key may only read (GET, its own requests). It can never approve or reject, least of
 * all its own request. packages/core has the last word.
 */
export function reviewerGuard(): MiddlewareHandler<OwnerEnvironment> {
  return sessionGuard(
    ["owner", "editor"],
    "Sign in to see approvals.",
    "Only the owner or an editor can see and decide approvals.",
    ["GET"],
  );
}

/**
 * The start of a route that lists readers (owner or editor): a signed-in session. A key may only
 * read (GET). packages/core checks the `subscribers:read` scope and has the last word.
 */
export function subscribersGuard(): MiddlewareHandler<OwnerEnvironment> {
  return sessionGuard(
    ["owner", "editor"],
    "Sign in to see subscribers.",
    "Only the owner or an editor can see subscribers.",
    ["GET"],
  );
}

/**
 * The start of a route for the Research agent (owner or editor): a signed-in session. An agent key
 * is never accepted, because only a person starts an agent (D-111). Nobody else gets in either.
 */
export function researchGuard(): MiddlewareHandler<OwnerEnvironment> {
  return sessionGuard(
    ["owner", "editor"],
    "Sign in to use the Research agent.",
    "Only the owner or an editor can use the Research agent.",
  );
}

/** Sample content (D-151): owner and editor, never a key. Removing it is a person's decision. */
export function samplesGuard(): MiddlewareHandler<OwnerEnvironment> {
  return sessionGuard(
    ["owner", "editor"],
    "Sign in to manage sample content.",
    "Only the owner or an editor can manage sample content.",
  );
}

/** Site stats (D-171): owner and editor, never a key. Agent access to the numbers comes in phase 2. */
export function statsGuard(): MiddlewareHandler<OwnerEnvironment> {
  return sessionGuard(
    ["owner", "editor"],
    "Sign in to see your site numbers.",
    "Only the owner or an editor can see the site numbers.",
  );
}

/** The Newsletter writing agent: owner and editor, never a key. Only a person starts an agent. */
export function newsletterGuard(): MiddlewareHandler<OwnerEnvironment> {
  return sessionGuard(
    ["owner", "editor"],
    "Sign in to use the Newsletter writing agent.",
    "Only the owner or an editor can use the Newsletter writing agent.",
  );
}

const ALL_METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"];

/** The secret in `Authorization: Bearer …`, or null when the header is missing or not a Bearer one. */
export function bearerSecret(header: string | undefined): string | null {
  const match = /^Bearer\s+(\S+)$/i.exec(header ?? "");
  return match ? (match[1] as string) : null;
}

/**
 * `keyMethods` are the HTTP methods where an agent key is accepted. Everywhere else a key gets 401,
 * as if it had not signed in. An unknown, revoked or ended key also gets 401, so a caller cannot
 * tell which it was.
 */
function sessionGuard(
  roles: readonly string[],
  signInMessage: string,
  deniedMessage: string,
  keyMethods: readonly string[] = [],
  upload = false,
): MiddlewareHandler<OwnerEnvironment> {
  return async (c, next) => {
    let actor: Actor | null = null;
    const secret = bearerSecret(c.req.header("authorization"));
    if (secret !== null) {
      // A key never falls back to a cookie: a request that shows a key is judged as a key.
      actor = await authenticateAgentKey(createDb(c.env.DB), secret);
      if (!actor) return c.json(refusal("not_signed_in", signInMessage), 401);
      // Where keys are not accepted the answer is the same as for no sign-in at all (docs/API.md).
      if (!keyMethods.includes(c.req.method)) {
        return c.json(refusal("not_signed_in", signInMessage), 401);
      }
    } else if (c.env.SITE_URL && c.env.BETTER_AUTH_SECRET && c.env.MASTER_KEY) {
      const auth: Auth = createAuth({
        db: createDb(c.env.DB),
        email: emailFor(c.env),
        secret: c.env.BETTER_AUTH_SECRET,
        baseURL: c.env.SITE_URL,
      });
      actor = actorFromSession(await auth.api.getSession({ headers: c.req.raw.headers }));
    }
    if (!actor) return c.json(refusal("not_signed_in", signInMessage), 401);
    if (actor.type === "user" && !roles.includes(actor.role)) {
      return c.json(refusal("not_allowed", deniedMessage), 403);
    }
    if (actor.type !== "user" && actor.type !== "agent_key") {
      return c.json(refusal("not_allowed", deniedMessage), 403);
    }
    const hasBody = ["POST", "PUT", "PATCH"].includes(c.req.method);
    // A route that takes a file wants a form (multipart). Every other route wants JSON.
    const wanted = upload ? "multipart/form-data" : "application/json";
    if (hasBody && !c.req.header("content-type")?.startsWith(wanted)) {
      return c.json(
        refusal(
          "invalid_input",
          upload ? "Send the file as a form (multipart/form-data)." : "Send the body as JSON.",
        ),
        400,
      );
    }
    c.set("actor", actor);
    await next();
  };
}
