import { call } from "./settings-api";

/** The menu has at most this many links. The server checks it too (D-168). */
export const MAX_MENU_ITEMS = 6;
/** A link name has at most this many characters. The server checks it too. */
export const MAX_MENU_LABEL = 30;

export interface MenuItem {
  label: string;
  slug: string;
}

export interface MenuPage {
  slug: string;
  title: string;
}

export interface SiteMenu {
  items: MenuItem[];
  /** The published pages the owner can choose from. */
  pages: MenuPage[];
}

export const menuApi = {
  get: async () => (await call<{ menu: SiteMenu }>("")).menu,
  save: async (items: MenuItem[]) =>
    (
      await call<{ menu: SiteMenu }>("", {
        method: "PATCH",
        body: JSON.stringify({ menu: { items } }),
      })
    ).menu,
};

/** Adds a page at the end, named after its title. A page already in the menu is left alone. */
export function addItem(items: MenuItem[], page: MenuPage): MenuItem[] {
  if (items.length >= MAX_MENU_ITEMS || items.some((item) => item.slug === page.slug)) return items;
  return [...items, { label: page.title.trim().slice(0, MAX_MENU_LABEL), slug: page.slug }];
}

export function moveItem(items: MenuItem[], index: number, direction: "up" | "down"): MenuItem[] {
  const target = direction === "up" ? index - 1 : index + 1;
  if (index < 0 || index >= items.length || target < 0 || target >= items.length) return items;
  const next = [...items];
  const [moved] = next.splice(index, 1);
  if (moved) next.splice(target, 0, moved);
  return next;
}

export const removeItem = (items: MenuItem[], index: number): MenuItem[] =>
  items.filter((_, position) => position !== index);

export const renameItem = (items: MenuItem[], index: number, label: string): MenuItem[] =>
  items.map((item, position) => (position === index ? { ...item, label } : item));

/** The published pages that are not in the menu yet. */
export const availablePages = (items: MenuItem[], pages: MenuPage[]): MenuPage[] =>
  pages.filter((page) => !items.some((item) => item.slug === page.slug));

/** The addresses in the menu whose page is not published now. Readers do not see these links. */
export const hiddenItems = (items: MenuItem[], pages: MenuPage[]): string[] =>
  items.filter((item) => !pages.some((page) => page.slug === item.slug)).map((item) => item.slug);

/** What is wrong with the menu, in plain words, or null. */
export function menuProblem(items: MenuItem[]): string | null {
  for (const [index, item] of items.entries()) {
    const label = item.label.trim();
    if (label.length === 0) return `Give link ${index + 1} a name, or remove it.`;
    if (label.length > MAX_MENU_LABEL) {
      return `Link ${index + 1} is too long. Use ${MAX_MENU_LABEL} characters or fewer.`;
    }
  }
  return null;
}

/** True when the list, its order or a name differs from what is saved. Spaces at the ends do not count. */
export function menuChanged(saved: MenuItem[], form: MenuItem[]): boolean {
  if (saved.length !== form.length) return true;
  return form.some(
    (item, index) => item.slug !== saved[index]?.slug || item.label.trim() !== saved[index]?.label,
  );
}
