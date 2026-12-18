import { type Db, inArray, user } from "@altpress/db";
import { CoreError } from "./errors";
import { type Actor, assertAllowed } from "./permissions";

/** The people who can be shown as an author: Owner, Editor and Author. Names only, never emails. */
export async function listAuthors(db: Db, actor: Actor): Promise<{ id: string; name: string }[]> {
  assertAllowed(actor, "posts.read");
  // A key has no business with the names of the team.
  if (actor.type !== "user") {
    throw new CoreError("not_allowed", "You do not have permission to do this.");
  }
  return db
    .select({ id: user.id, name: user.name })
    .from(user)
    .where(inArray(user.role, ["owner", "editor", "author"]))
    .orderBy(user.name)
    .limit(200);
}
