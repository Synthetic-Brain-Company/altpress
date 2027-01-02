import { expect, test } from "@playwright/test";
import { signInAsOwner } from "./helpers";

// Settings is one layout: the title "Settings" across the top, a short menu beside or above the
// section, and each section starts with its own smaller heading. Sections that are not built yet
// are not shown.

const SECTIONS = [
  ["/admin/settings/publication", "Publication"],
  ["/admin/settings/design", "Site design"],
  ["/admin/settings/code", "Site code"],
  ["/admin/settings/email", "Email sending"],
  ["/admin/settings/team", "Team"],
  ["/admin/settings/labels", "Tags and categories"],
  ["/admin/settings/keys", "Agent keys and API"],
] as const;

test("Settings has one title, a menu of the built sections, and a heading for each section", async ({
  page,
}) => {
  await signInAsOwner(page);
  await page.goto("/admin/settings/publication");

  // One h1 for the whole page, above both columns.
  await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
  await expect(page.getByRole("heading", { level: 1, name: "Settings" })).toBeVisible();

  const menu = page.getByRole("navigation", { name: "Settings" });
  for (const [, name] of SECTIONS) {
    await expect(menu.getByRole("button", { name, exact: true })).toBeVisible();
  }
  // Not built yet, so not shown.
  for (const name of ["Domain", "Backups", "Danger zone"]) {
    await expect(menu.getByText(name, { exact: true })).toHaveCount(0);
  }

  for (const [path, name] of SECTIONS) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
    await expect(page.getByRole("heading", { level: 2, name, exact: true })).toBeVisible();
    await expect(menu.getByRole("button", { name, exact: true })).toHaveAttribute(
      "aria-current",
      "page",
    );
  }
});

test("a menu link opens its section", async ({ page }) => {
  await signInAsOwner(page);
  await page.goto("/admin/settings/publication");
  await page
    .getByRole("navigation", { name: "Settings" })
    .getByRole("button", { name: "Team", exact: true })
    .click();
  await expect(page).toHaveURL(/\/admin\/settings\/team$/);
  await expect(page.getByRole("heading", { level: 2, name: "Team", exact: true })).toBeVisible();
});

test("two columns on a wide screen, one row of links over the section on a narrow one", async ({
  page,
}) => {
  await signInAsOwner(page);
  await page.goto("/admin/settings/publication");
  await expect(
    page.getByRole("heading", { level: 2, name: "Publication", exact: true }),
  ).toBeVisible();
  const wide = (page.viewportSize()?.width ?? 0) >= 1024;

  const look = await page.evaluate(() => {
    const nav = document.querySelector("nav[aria-label='Settings']") as HTMLElement;
    const section = document.querySelector("main h2") as HTMLElement;
    const title = document.querySelector("main h1") as HTMLElement;
    const navBox = nav.getBoundingClientRect();
    const sectionBox = section.getBoundingClientRect();
    const titleBox = title.getBoundingClientRect();
    return {
      navWidth: Math.round(navBox.width),
      navBottom: Math.round(navBox.bottom),
      navTop: Math.round(navBox.top),
      navRight: Math.round(navBox.right),
      sectionTop: Math.round(sectionBox.top),
      sectionLeft: Math.round(sectionBox.left),
      titleBottom: Math.round(titleBox.bottom),
      pageScrollsSideways: document.documentElement.scrollWidth > window.innerWidth,
    };
  });

  // The title is above the menu in both layouts.
  expect(look.navTop).toBeGreaterThanOrEqual(look.titleBottom);
  expect(look.pageScrollsSideways).toBe(false);
  if (wide) {
    expect(look.navWidth).toBe(176);
    // The section sits to the right of the menu, and starts level with it.
    expect(look.sectionLeft).toBeGreaterThanOrEqual(look.navRight);
    expect(look.sectionTop).toBeLessThan(look.navBottom);
  } else {
    // The section sits under the row of links.
    expect(look.sectionTop).toBeGreaterThanOrEqual(look.navBottom);
  }
});
