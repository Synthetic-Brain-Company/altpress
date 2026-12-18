import { call } from "./settings-api";

export const MAX_CATEGORY_LENGTH = 40;

export interface CategoryItem {
  id: string;
  name: string;
  slug: string;
}

export interface CategoryWithCount extends CategoryItem {
  postCount: number;
}

export const categoriesApi = {
  list: () => call<{ data: CategoryWithCount[] }>("", {}, "/api/v1/categories"),
  /** Makes a category. If one with the same address is there, that one comes back. */
  create: (name: string) =>
    call<CategoryItem>(
      "",
      { method: "POST", body: JSON.stringify({ name }) },
      "/api/v1/categories",
    ),
  /** A category ID puts the post in it. null takes the post out of its category. */
  save: (postId: string, categoryId: string | null) =>
    call<{ category: CategoryItem | null }>(
      `/${postId}`,
      { method: "PATCH", body: JSON.stringify({ categoryId }) },
      "/api/v1/posts",
    ),
};

/** Only an Owner or an Editor may make a category. The server checks it again. */
export function canMakeCategories(role: unknown): boolean {
  return role === "owner" || role === "editor";
}

export function categoryValue(category: CategoryItem | null): string {
  return category?.id ?? "";
}

/** The ID to send for what the box says. "" means no category. */
export function categoryToSend(value: string): string | null {
  return value === "" ? null : value;
}

/** A new name as the writer typed it: spaces trimmed and collapsed. "" if there is nothing to add. */
export function cleanCategoryName(typed: string): string {
  return typed.trim().replace(/\s+/g, " ");
}
