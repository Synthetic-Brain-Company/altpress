import { type Db, eq, inArray, session, user } from "@altpress/db";
import { generateId } from "@altpress/ids";
import { activityInsert } from "./activity";
import { CoreError } from "./errors";
import { type Actor, assertAllowed } from "./permissions";

/** The roles the Owner can give. There is one Owner, made by the setup command. */
export const TEAM_ROLES = ["editor", "author"] as const;
export type TeamRole = (typeof TEAM_ROLES)[number];

const MAX_NAME_LENGTH = 100;
const MAX_EMAIL_LENGTH = 254;
// biome-ignore lint/suspicious/noControlCharactersInRegex: this is the check for them.
const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f]/;
const EMAIL_FORMAT = /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/;

export interface TeamMember {
  id: string;
  name: string;
  email: string;
  role: "owner" | "editor" | "author";
  createdAt: Date;
}

function invalid(message: string, field: string): CoreError {
  return new CoreError("invalid_input", message, field);
}

function checkedRole(value: unknown): TeamRole {
  if (typeof value !== "string" || !(TEAM_ROLES as readonly string[]).includes(value)) {
    throw invalid("Choose Editor or Author.", "role");
  }
  return value as TeamRole;
}

function checkedName(value: unknown): string {
  if (typeof value !== "string") throw invalid("The name must be text.", "name");
  const name = value.trim().replace(/\s+/g, " ");
  if (name.length === 0) throw invalid("Write the person's name.", "name");
  if (name.length > MAX_NAME_LENGTH) {
    throw invalid(`A name can be at most ${MAX_NAME_LENGTH} characters.`, "name");
  }
  if (CONTROL_CHARACTERS.test(name))
    throw invalid("A name cannot hold control characters.", "name");
  return name;
}

function checkedEmail(value: unknown): string {
  if (typeof value !== "string") throw invalid("The email address must be text.", "email");
  const email = value.trim().toLowerCase();
  if (email.length > MAX_EMAIL_LENGTH || !EMAIL_FORMAT.test(email)) {
    throw invalid("This email address does not look right. Check it and try again.", "email");
  }
  return email;
}

/** The people on the team, Owner first. Only the Owner may see this: it shows email addresses. */
export async function listTeam(db: Db, actor: Actor): Promise<TeamMember[]> {
  assertAllowed(actor, "settings.manage");
  const rows = await db
    .select({
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      createdAt: user.createdAt,
    })
    .from(user)
    .where(inArray(user.role, ["owner", "editor", "author"]))
    .orderBy(user.name)
    .limit(200);
  const members = rows.flatMap((row) =>
    row.role === "reader" ? [] : [{ ...row, role: row.role } satisfies TeamMember],
  );
  return [
    ...members.filter((m) => m.role === "owner"),
    ...members.filter((m) => m.role !== "owner"),
  ];
}

/**
 * Adds a person. They sign in with a magic link sent to their address, so nothing is sent from
 * here. A reader who is already known (same address) is moved up to the role. Someone already on
 * the team is a conflict. Only the Owner may, and the Owner role cannot be given.
 */
export async function addTeamMember(
  db: Db,
  actor: Actor,
  input: { name: unknown; email: unknown; role: unknown },
): Promise<TeamMember> {
  assertAllowed(actor, "settings.manage");
  const name = checkedName(input.name);
  const email = checkedEmail(input.email);
  const role = checkedRole(input.role);

  const [earlier] = await db.select().from(user).where(eq(user.email, email)).limit(1);
  if (earlier && earlier.role !== "reader") {
    throw new CoreError("conflict", "This person is already on your team.", "email");
  }
  const id = earlier?.id ?? generateId("usr");
  try {
    await db.batch([
      earlier
        ? db.update(user).set({ role, updatedAt: new Date() }).where(eq(user.id, id))
        : db.insert(user).values({ id, name, email, emailVerified: false, role }),
      activityInsert(db, actor, {
        action: "team.added",
        targetType: "user",
        targetId: id,
        // Never the email address: the log must not hold one.
        details: { role },
      }),
    ]);
  } catch (error) {
    // Two requests added the same address at the same moment: the database let only one win.
    const [other] = await db.select({ role: user.role }).from(user).where(eq(user.email, email));
    if (other && other.role !== "reader") {
      throw new CoreError("conflict", "This person is already on your team.", "email");
    }
    throw error;
  }
  const [row] = await db.select().from(user).where(eq(user.id, id)).limit(1);
  if (!row || row.role === "reader" || row.role === "owner")
    throw new Error("The person was not saved.");
  return { id: row.id, name: row.name, email: row.email, role: row.role, createdAt: row.createdAt };
}

/** The member to change: on the team and not the Owner (the only caller). Anything else is "not found". */
async function memberToChange(db: Db, id: string) {
  const [row] = await db.select().from(user).where(eq(user.id, id)).limit(1);
  if (!row || row.role === "reader") throw new CoreError("not_found", "This person was not found.");
  if (row.role === "owner") {
    throw new CoreError("conflict", "The Owner's role cannot be changed.");
  }
  return row;
}

/** Moves a member between Editor and Author. A change to the Owner is refused. */
export async function changeTeamRole(
  db: Db,
  actor: Actor,
  id: string,
  roleValue: unknown,
): Promise<TeamMember> {
  assertAllowed(actor, "settings.manage");
  const role = checkedRole(roleValue);
  const row = await memberToChange(db, id);
  await db.batch([
    db.update(user).set({ role, updatedAt: new Date() }).where(eq(user.id, id)),
    activityInsert(db, actor, {
      action: "team.role_changed",
      targetType: "user",
      targetId: id,
      details: { from: row.role, to: role },
    }),
  ]);
  return { id: row.id, name: row.name, email: row.email, role, createdAt: row.createdAt };
}

/**
 * Takes a person off the team. Nothing is deleted: the person becomes a reader, so their posts and
 * the activity log keep their name, and every session they have is ended. The Owner cannot be removed. A session cookie kept in the browser can last up to a minute (Better Auth
 * caches it for that long).
 */
export async function removeTeamMember(db: Db, actor: Actor, id: string): Promise<void> {
  assertAllowed(actor, "settings.manage");
  const row = await memberToChange(db, id);
  await db.batch([
    db.update(user).set({ role: "reader", updatedAt: new Date() }).where(eq(user.id, id)),
    db.delete(session).where(eq(session.userId, id)),
    activityInsert(db, actor, {
      action: "team.removed",
      targetType: "user",
      targetId: id,
      details: { role: row.role },
    }),
  ]);
}
