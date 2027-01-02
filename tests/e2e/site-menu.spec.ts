import { expect, type Page, test } from "@playwright/test";
import { expectAccessible, signInAsOwner, unique, watchProblems } from "./helpers";

// Pages and the menu (D-168). A page is started from the menu card, published like a post, and then
// put in the menu of the public site from Settings > Publication.

async function publishedPage(page: Page, title: string) {
  await page.goto("/admin/settings/publication");
  await page.getByRole("button", { name: "Start a page" }).click();
  await expect(page).toHaveURL(/\/admin\/posts\/pst_/);
  await expect(page.locator('.ProseMirror[contenteditable="true"]')).toBeVisible();
  await page.getByRole("textbox", { name: "Title", exact: true }).fill(title);
  await page.locator(".ProseMirror").click();
  await page.keyboard.type("Words for the page.");
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Publish", exact: true }).click();
  const drawer = page.getByRole("dialog", { name: "Publish this post" });
  await drawer.getByRole("button", { name: "Publish now" }).click();
  await expect(drawer).toBeHidden();
}

test("a page is made, published and put in the menu, and readers see the link @desktop", async ({
  page,
}) => {
  const problems = watchProblems(page);
  await signInAsOwner(page);
  const title = unique("About us");
  await publishedPage(page, title);

  await page.goto("/admin/settings/publication");
  await expect(
    page.getByRole("heading", { name: "Publication", level: 2, exact: true }),
  ).toBeVisible();
  const menu = page.getByRole("region", { name: "Menu" });
  await menu.getByLabel("Add a page").selectOption({ label: title });
  await menu.getByRole("button", { name: "Add to menu" }).click();
  const label = menu.getByRole("textbox", { name: /^Link \d+ name$/ }).last();
  await expect(label).toHaveValue(title.slice(0, 30));
  await label.fill("Who we are");
  await expectAccessible(page, "the publication settings");
  await menu.getByRole("button", { name: "Save menu" }).click();
  await expect(menu.getByText("Menu saved.")).toBeVisible();

  // Readers see the link in the header of a public page.
  const html = await (await page.request.get("/search")).text();
  expect(html).toContain(">Who we are</a>");

  // Taking it out and saving again removes it.
  await menu.getByRole("button", { name: "Remove Who we are" }).click();
  await menu.getByRole("button", { name: "Save menu" }).click();
  await expect(menu.getByText("Menu saved.")).toBeVisible();
  expect(await (await page.request.get("/search")).text()).not.toContain(">Who we are</a>");
  expect(problems).toEqual([]);
});

test("the name is changed and saved @desktop", async ({ page }) => {
  await signInAsOwner(page);
  await page.goto("/admin/settings/publication");
  const field = page.getByLabel("Publication name");
  const original = await field.inputValue();
  const renamed = unique("Press");
  await field.fill(renamed);
  await page.getByRole("button", { name: "Save name" }).click();
  await expect(page.getByText("Name saved.")).toBeVisible();
  expect(await (await page.request.get("/search")).text()).toContain(renamed);

  await field.fill(original);
  await page.getByRole("button", { name: "Save name" }).click();
  await expect(page.getByText("Name saved.")).toBeVisible();
});

test("a menu that cannot be loaded shows an error with a way to try again", async ({ page }) => {
  await signInAsOwner(page);
  await page.route("**/api/v1/settings", (route) =>
    route.fulfill({
      status: 500,
      contentType: "application/json",
      body: JSON.stringify({ error: { code: "server_error", message: "Try again.", field: null } }),
    }),
  );
  await page.goto("/admin/settings/publication");
  await expect(page.getByRole("alert").first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Try again" }).first()).toBeVisible();
});
