import type { Db } from "@altpress/db";
import { CoreError } from "./errors";
import { type Actor, assertAllowed } from "./permissions";
import { getSetting, readSettingForServer, setSetting } from "./settings";

export const DESIGN_THEMES = ["paper", "column", "ledger"] as const;
/** The reader themes that are built (D-150). `theme` above is older and only drives the dashboard preview. */
export const READER_THEMES = ["margin", "concrete"] as const;
export const DESIGN_ACCENTS = ["indigo", "teal", "red", "brown", "ink"] as const;
export const DESIGN_HEADINGS = ["serif", "sans"] as const;
const MAX_TAGLINE_LENGTH = 140;
// Control characters in a tagline could break a page title or a feed.
// biome-ignore lint/suspicious/noControlCharactersInRegex: this is the check for them.
const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f]/;

const SETTING_KEY = "site.design";

/** How the public site looks. Saved as one setting so a change is all or nothing. */
export interface SiteDesign {
  /** Which look readers see: Margin (the default) or Concrete. Only the owner can change it. */
  readerTheme: (typeof READER_THEMES)[number];
  theme: (typeof DESIGN_THEMES)[number];
  accent: (typeof DESIGN_ACCENTS)[number];
  headings: (typeof DESIGN_HEADINGS)[number];
  tagline: string;
  showSignup: boolean;
  showTopics: boolean;
  showReadingTime: boolean;
}

export const DEFAULT_SITE_DESIGN: SiteDesign = {
  readerTheme: "margin",
  theme: "paper",
  accent: "indigo",
  headings: "serif",
  tagline: "",
  showSignup: true,
  showTopics: true,
  showReadingTime: false,
};

function pick<T extends string>(allowed: readonly T[], value: unknown, fallback: T): T {
  return allowed.find((item) => item === value) ?? fallback;
}

function flag(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

/** Reads a saved value. Anything missing or odd falls back to the default, so a bad row never breaks a page. */
function normalise(value: unknown): SiteDesign {
  const saved =
    typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};
  const d = DEFAULT_SITE_DESIGN;
  return {
    readerTheme: pick(READER_THEMES, saved.readerTheme, d.readerTheme),
    theme: pick(DESIGN_THEMES, saved.theme, d.theme),
    accent: pick(DESIGN_ACCENTS, saved.accent, d.accent),
    headings: pick(DESIGN_HEADINGS, saved.headings, d.headings),
    tagline: typeof saved.tagline === "string" ? saved.tagline : d.tagline,
    showSignup: flag(saved.showSignup, d.showSignup),
    showTopics: flag(saved.showTopics, d.showTopics),
    showReadingTime: flag(saved.showReadingTime, d.showReadingTime),
  };
}

export async function getSiteDesign(db: Db, actor: Actor): Promise<SiteDesign> {
  assertAllowed(actor, "settings.manage");
  return normalise(await getSetting(db, actor, SETTING_KEY));
}

/** For the public site, which has no signed-in person. */
export async function readSiteDesignForServer(db: Db): Promise<SiteDesign> {
  return normalise(await readSettingForServer(db, SETTING_KEY));
}

/** Saves the fields that were sent and keeps the rest. */
export async function saveSiteDesign(
  db: Db,
  actor: Actor,
  change: Partial<SiteDesign>,
): Promise<SiteDesign> {
  assertAllowed(actor, "settings.manage");
  const current = await getSiteDesign(db, actor);

  const checks: [keyof SiteDesign, readonly string[]][] = [
    ["readerTheme", READER_THEMES],
    ["theme", DESIGN_THEMES],
    ["accent", DESIGN_ACCENTS],
    ["headings", DESIGN_HEADINGS],
  ];
  for (const [field, allowed] of checks) {
    const value = change[field];
    if (value !== undefined && !allowed.includes(value as string)) {
      throw new CoreError("invalid_input", `Choose one of: ${allowed.join(", ")}.`, field);
    }
  }
  const tagline = change.tagline?.trim();
  if (
    tagline !== undefined &&
    (tagline.length > MAX_TAGLINE_LENGTH || CONTROL_CHARACTERS.test(tagline))
  ) {
    throw new CoreError(
      "invalid_input",
      `Keep the tagline to ${MAX_TAGLINE_LENGTH} characters, on one line.`,
      "tagline",
    );
  }
  for (const field of ["showSignup", "showTopics", "showReadingTime"] as const) {
    const value = change[field];
    if (value !== undefined && typeof value !== "boolean") {
      throw new CoreError("invalid_input", "Send true or false.", field);
    }
  }

  const next = normalise({ ...current, ...change, ...(tagline === undefined ? {} : { tagline }) });
  await setSetting(db, actor, SETTING_KEY, next);
  return next;
}
