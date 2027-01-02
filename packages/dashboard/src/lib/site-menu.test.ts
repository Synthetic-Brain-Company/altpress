import { describe, expect, it } from "vitest";
import {
  addItem,
  availablePages,
  hiddenItems,
  MAX_MENU_ITEMS,
  type MenuItem,
  menuChanged,
  menuProblem,
  moveItem,
  removeItem,
  renameItem,
} from "./site-menu";

const about: MenuItem = { label: "About", slug: "about" };
const contact: MenuItem = { label: "Contact", slug: "contact" };
const pages = [
  { slug: "about", title: "About us" },
  { slug: "contact", title: "Contact" },
  { slug: "press", title: "Press" },
];

describe("addItem", () => {
  it("adds the page at the end, named after its title", () => {
    expect(addItem([about], { slug: "press", title: "Press" })).toEqual([
      about,
      { label: "Press", slug: "press" },
    ]);
  });

  it("cuts a long title to the limit for a label", () => {
    const out = addItem([], { slug: "long", title: "x".repeat(80) });
    expect(out[0]?.label.length).toBe(30);
  });

  it("does nothing for a page that is in the menu or when the menu is full", () => {
    expect(addItem([about], { slug: "about", title: "About us" })).toEqual([about]);
    const full = Array.from({ length: MAX_MENU_ITEMS }, (_, i) => ({
      label: `L${i}`,
      slug: `s${i}`,
    }));
    expect(addItem(full, { slug: "more", title: "More" })).toEqual(full);
  });
});

describe("moveItem", () => {
  it("moves an item up or down by one", () => {
    expect(moveItem([about, contact], 1, "up")).toEqual([contact, about]);
    expect(moveItem([about, contact], 0, "down")).toEqual([contact, about]);
  });

  it("does nothing at the ends and for a bad index", () => {
    expect(moveItem([about, contact], 0, "up")).toEqual([about, contact]);
    expect(moveItem([about, contact], 1, "down")).toEqual([about, contact]);
    expect(moveItem([about], 5, "up")).toEqual([about]);
  });
});

describe("removeItem and renameItem", () => {
  it("takes one item out", () => {
    expect(removeItem([about, contact], 0)).toEqual([contact]);
  });

  it("changes one label and leaves the others", () => {
    expect(renameItem([about, contact], 1, "Write to us")).toEqual([
      about,
      { label: "Write to us", slug: "contact" },
    ]);
  });
});

describe("availablePages", () => {
  it("lists the pages that are not in the menu yet", () => {
    expect(availablePages([about], pages).map((page) => page.slug)).toEqual(["contact", "press"]);
  });
});

describe("hiddenItems", () => {
  it("finds items whose page is no longer published", () => {
    expect(hiddenItems([about, { label: "Old", slug: "old" }], pages)).toEqual(["old"]);
  });
});

describe("menuProblem", () => {
  it("is null for a good menu, even an empty one", () => {
    expect(menuProblem([])).toBeNull();
    expect(menuProblem([about, contact])).toBeNull();
  });

  it("says which link has no name", () => {
    expect(menuProblem([about, { label: "  ", slug: "contact" }])).toBe(
      "Give link 2 a name, or remove it.",
    );
  });

  it("says when a name is too long", () => {
    expect(menuProblem([{ label: "x".repeat(31), slug: "about" }])).toBe(
      "Link 1 is too long. Use 30 characters or fewer.",
    );
  });
});

describe("menuChanged", () => {
  it("compares the list, the order and the labels", () => {
    expect(menuChanged([about], [about])).toBe(false);
    expect(menuChanged([about, contact], [contact, about])).toBe(true);
    expect(menuChanged([about], [{ ...about, label: "Who we are" }])).toBe(true);
    expect(menuChanged([about], [{ ...about, label: "About " }])).toBe(false);
  });
});
