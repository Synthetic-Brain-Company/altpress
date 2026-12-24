import { type Db, inArray, subscribers } from "@altpress/db";
import { generateId } from "@altpress/ids";
import { activityInsert } from "./activity";
import { CoreError } from "./errors";
import { assertCanImport, importedDate } from "./import-posts";
import type { Actor } from "./permissions";
import { normalizeEmail } from "./subscribers";

/** Most people in one call. The dashboard sends a big list in parts. */
export const MAX_IMPORT_PEOPLE = 100;

/** Where the list came from. It is kept as the subscriber's `source`. */
export type ImportSource = "substack" | "csv";

export interface ImportedPerson {
  email: unknown;
  /** The day they joined on the old site (an ISO text), if the export has it. */
  joinedAt?: unknown;
}

export interface ImportSubscribersResult {
  /** Made as "waiting to confirm". */
  added: number;
  /** Already on the list, with any status. They are not changed. */
  already: number;
  /** Not an email address, or a repeat inside this call. */
  invalid: number;
}

/**
 * Puts people from another site on the list as `pending`: waiting to confirm. Nobody is emailed,
 * nobody gets a token and nobody goes to Resend from here. A person becomes a contact only after
 * they confirm (double opt-in, CLAUDE.md > Hard rules 4), and that happens the same way as for the
 * sign-up form. Anyone who is already on the list keeps what they have: a person who unsubscribed,
 * bounced or complained is never put back. The activity entry holds counts, never an address.
 */
export async function importSubscribers(
  db: Db,
  actor: Actor,
  input: { source: ImportSource; people: ImportedPerson[] },
  now: Date = new Date(),
): Promise<ImportSubscribersResult> {
  assertCanImport(actor);
  if (input.people.length === 0 || input.people.length > MAX_IMPORT_PEOPLE) {
    throw new CoreError(
      "invalid_input",
      `Send between 1 and ${MAX_IMPORT_PEOPLE} people at a time.`,
      "people",
    );
  }

  const wanted = new Map<string, Date>();
  let invalid = 0;
  for (const person of input.people) {
    const email = normalizeEmail(person.email);
    if (!email || wanted.has(email)) {
      invalid += 1;
      continue;
    }
    wanted.set(email, importedDate(person.joinedAt, now) ?? now);
  }

  const known = new Set(
    wanted.size === 0
      ? []
      : (
          await db
            .select({ email: subscribers.email })
            .from(subscribers)
            .where(inArray(subscribers.email, [...wanted.keys()]))
        ).map((row) => row.email),
  );
  const fresh = [...wanted].filter(([email]) => !known.has(email));

  const statements = fresh.map(([email, joined]) =>
    db
      .insert(subscribers)
      .values({
        id: generateId("sub"),
        email,
        status: "pending",
        source: input.source,
        requestedAt: joined,
      })
      .onConflictDoNothing()
      .returning({ id: subscribers.id }),
  );
  let added = 0;
  const [first, ...rest] = statements;
  if (first) {
    // A person who signed up in the meantime makes the insert do nothing, and is not counted.
    for (const rows of await db.batch([first, ...rest])) added += rows.length;
    await activityInsert(db, actor, {
      action: "subscribers.imported",
      targetType: "import",
      details: { source: input.source, added, already: wanted.size - added, invalid },
    });
  }
  return { added, already: wanted.size - added, invalid };
}
