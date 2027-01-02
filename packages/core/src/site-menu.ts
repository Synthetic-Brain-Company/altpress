import { and, type Db, eq, inArray, isNull, posts } from "@altpress/db";
import { CoreError } from "./errors";
import { type Actor, assertAllowed } from "./permissions";
import { getSetting, readSettingForServer, setSetting } from "./settings";

export const MAX_MENU_ITEMS = 6;
export const MAX_MENU_LABEL_LENGTH = 30;
// Control characters in a label could break the page.
// biome-ignore lint/suspicious/noControlCharactersInRegex: this is the check for them.
const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f]/;
const SETTING_KEY = "site.menu";

/** One link in the header of the public site. It points at a published page. */
export interface MenuItem {
  label: string;
  slug: string;
}

/** A page the owner can put in the menu. */
export interface MenuPage {
  slug: string;
  title: string;
}

const livePage = and(
  eq(posts.kind, "page"),
  eq(posts.status, "published"),
  isNull(posts.deletedAt),
);

/** Reads a saved value. Anything odd is dropped, so a bad row never breaks a page. */
function normalise(value: unknown): MenuItem[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry: unknown) => {
    if (typeof entry !== "object" || entry === null) return [];
    const { label, slug } = entry as Record<string, unknown>;
    return typeof label === "string" && typeof slug === "string" ? [{ label, slug }] : [];
  });
}

async function liveSlugs(db: Db, slugs: string[]): Promise<Set<string>> {
  if (slugs.length === 0) return new Set();
  const rows = await db
    .select({ slug: posts.slug })
    .from(posts)
    .where(and(livePage, inArray(posts.slug, slugs)));
  return new Set(rows.map((row) => row.slug));
}

/** The saved items and the published pages to choose from, for the dashboard. */
export async function getSiteMenu(
  db: Db,
  actor: Actor,
): Promise<{ items: MenuItem[]; pages: MenuPage[] }> {
  assertAllowed(actor, "settings.manage");
  const [items, pages] = await Promise.all([
    getSetting(db, actor, SETTING_KEY).then(normalise),
    db
      .select({ slug: posts.slug, title: posts.title })
      .from(posts)
      .where(livePage)
      .orderBy(posts.title, posts.id),
  ]);
  return { items, pages };
}

/** For the public site: the saved items whose page is still published, in the saved order. */
export async function readSiteMenuForServer(db: Db): Promise<MenuItem[]> {
  const items = normalise(await readSettingForServer(db, SETTING_KEY));
  const live = await liveSlugs(
    db,
    items.map((item) => item.slug),
  );
  return items.filter((item) => live.has(item.slug));
}

/** Saves the whole menu. Every item must be a published page, so a link never goes nowhere. */
export async function saveSiteMenu(db: Db, actor: Actor, items: MenuItem[]): Promise<void> {
  assertAllowed(actor, "settings.manage");
  if (!Array.isArray(items) || items.length > MAX_MENU_ITEMS) {
    throw new CoreError(
      "invalid_input",
      `The menu can have up to ${MAX_MENU_ITEMS} links.`,
      "menu",
    );
  }
  const cleaned = items.map((item) => ({
    label: typeof item?.label === "string" ? item.label.trim() : "",
    slug: typeof item?.slug === "string" ? item.slug : "",
  }));
  for (const item of cleaned) {
    if (
      item.label.length === 0 ||
      item.label.length > MAX_MENU_LABEL_LENGTH ||
      CONTROL_CHARACTERS.test(item.label)
    ) {
      throw new CoreError(
        "invalid_input",
        `Each link needs a name of 1 to ${MAX_MENU_LABEL_LENGTH} characters, on one line.`,
        "menu",
      );
    }
  }
  const slugs = cleaned.map((item) => item.slug);
  if (new Set(slugs).size !== slugs.length) {
    throw new CoreError("invalid_input", "Each page can be in the menu once.", "menu");
  }
  const live = await liveSlugs(db, slugs);
  if (slugs.some((slug) => !live.has(slug))) {
    throw new CoreError(
      "invalid_input",
      "Each link must go to a published page. Publish the page first, then add it.",
      "menu",
    );
  }
  await setSetting(db, actor, SETTING_KEY, cleaned);
}
