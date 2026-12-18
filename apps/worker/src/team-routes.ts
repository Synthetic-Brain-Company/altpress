import {
  addTeamMember,
  CoreError,
  changeTeamRole,
  listTeam,
  removeTeamMember,
  TEAM_ROLES,
  type TeamMember,
} from "@altpress/core";
import { createDb } from "@altpress/db";
import { Hono } from "hono";
import { z } from "zod";
import { type OwnerEnvironment, ownerGuard } from "./owner-guard";

function error(code: string, message: string, field: string | null = null) {
  return { error: { code, message, field } };
}

const addBody = z
  .object({
    name: z.string().max(300),
    email: z.string().max(400),
    // packages/core checks the role again and says what to do.
    role: z.string().max(20),
  })
  .strict();

const changeBody = z.object({ role: z.string().max(20) }).strict();

/** The shape the API sends. Times are ISO 8601 in UTC. */
function present(member: TeamMember) {
  return {
    id: member.id,
    name: member.name,
    email: member.email,
    role: member.role,
    createdAt: member.createdAt.toISOString(),
  };
}

function refuse(issue: z.core.$ZodIssue | undefined) {
  return error(
    "invalid_input",
    issue?.message ?? "Check the values and try again.",
    issue?.path.join(".") || null,
  );
}

/**
 * Team routes at /api/v1/team. Only a signed-in owner may call them. Never a key: a key must not
 * be able to give anyone access to the site.
 */
export function teamRoutes() {
  const app = new Hono<OwnerEnvironment>();
  app.use(
    "*",
    ownerGuard({
      signIn: "Sign in to use the team.",
      denied: "Only the owner can manage the team.",
    }),
  );

  app.get("/", async (c) => {
    const team = await listTeam(createDb(c.env.DB), c.get("actor"));
    c.header("cache-control", "no-store");
    return c.json({ data: team.map(present), roles: TEAM_ROLES });
  });

  app.post("/", async (c) => {
    const parsed = addBody.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json(refuse(parsed.error.issues[0]), 400);
    const member = await addTeamMember(createDb(c.env.DB), c.get("actor"), parsed.data);
    return c.json(present(member), 201);
  });

  app.patch("/:id", async (c) => {
    const parsed = changeBody.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json(refuse(parsed.error.issues[0]), 400);
    const member = await changeTeamRole(
      createDb(c.env.DB),
      c.get("actor"),
      c.req.param("id"),
      parsed.data.role,
    );
    return c.json(present(member));
  });

  app.delete("/:id", async (c) => {
    await removeTeamMember(createDb(c.env.DB), c.get("actor"), c.req.param("id"));
    return c.body(null, 204);
  });

  app.onError((caught, c) => {
    if (caught instanceof CoreError) {
      const status = (
        { invalid_input: 400, not_allowed: 403, not_found: 404, conflict: 409 } as const
      )[caught.code];
      return c.json(error(caught.code, caught.message, caught.field), status);
    }
    console.error("Unhandled error:", caught.name);
    return c.json(error("internal_error", "Something went wrong on our side. Try again."), 500);
  });

  return app;
}
