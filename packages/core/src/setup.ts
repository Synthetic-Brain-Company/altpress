import type { Db } from "@altpress/db";
import { CoreError } from "./errors";
import { type Actor, assertAllowed } from "./permissions";
import { getSetting, setSetting } from "./settings";

const NAME_SETTING = "site.name";
const COMPLETED_SETTING = "setup.completed";
const MAX_NAME_LENGTH = 80;
// biome-ignore lint/suspicious/noControlCharactersInRegex: this is the check for them.
const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f]/;

/** What the setup wizard needs to know. `siteName` is empty until the owner names the publication. */
export interface SetupState {
  siteName: string;
  completed: boolean;
}

export async function getSetupState(db: Db, actor: Actor): Promise<SetupState> {
  assertAllowed(actor, "settings.manage");
  const [name, completed] = await Promise.all([
    getSetting(db, actor, NAME_SETTING),
    getSetting(db, actor, COMPLETED_SETTING),
  ]);
  return {
    siteName: typeof name === "string" ? name : "",
    completed: completed === true,
  };
}

/** The publication's name, shown on the site, in the side menu and in sign-in emails. */
export async function saveSiteName(db: Db, actor: Actor, name: string): Promise<void> {
  assertAllowed(actor, "settings.manage");
  const trimmed = name.trim();
  if (
    trimmed.length === 0 ||
    trimmed.length > MAX_NAME_LENGTH ||
    CONTROL_CHARACTERS.test(trimmed)
  ) {
    throw new CoreError(
      "invalid_input",
      `Enter a name of 1 to ${MAX_NAME_LENGTH} characters, on one line.`,
      "name",
    );
  }
  await setSetting(db, actor, NAME_SETTING, trimmed);
}

/** Marks the wizard as finished or skipped. It cannot be turned off again. */
export async function completeSetup(db: Db, actor: Actor): Promise<void> {
  assertAllowed(actor, "settings.manage");
  await setSetting(db, actor, COMPLETED_SETTING, true);
}
