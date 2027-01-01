import { expect, test } from "@playwright/test";
import { signInAsOwner, unique, watchProblems } from "./helpers";

// The posts list was a dead end: the title was plain text and the only way into the editor was
// "New post". A writer could not open a post they had already made.

test("a writer opens an existing post from the list, edits it, and sees the change in the list", async ({
  page,
}) => {
  const problems = watchProblems(page);
  const title = unique("Opened from the list");
  const newTitle = unique("Renamed from the list");
  await signInAsOwner(page);

  // Make a post, then leave the editor.
  await page.getByRole("button", { name: "New post" }).first().click();
  await expect(page).toHaveURL(/\/admin\/posts\/pst_/);
  const saved = page.waitForResponse(
    (response) =>
      response.request().method() === "PATCH" && /\/api\/v1\/posts\/pst_/.test(response.url()),
  );
  await page.getByRole("textbox", { name: "Title", exact: true }).fill(title);
  await saved;
  await page.goto("/admin/posts");
  await expect(page).toHaveURL(/\/admin\/posts$/);

  // The title is a link into the editor.
  await page.getByRole("link", { name: title, exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/posts\/pst_/);
  await expect(page.getByRole("textbox", { name: "Title", exact: true })).toHaveValue(title);

  // The Edit button does the same thing.
  await page.goBack();
  await expect(page).toHaveURL(/\/admin\/posts$/);
  await page.getByRole("link", { name: `Edit ${title}` }).click();
  await expect(page).toHaveURL(/\/admin\/posts\/pst_/);

  // Edit it, save, and find the new title in the list.
  const renamed = page.waitForResponse(
    (response) =>
      response.request().method() === "PATCH" && /\/api\/v1\/posts\/pst_/.test(response.url()),
  );
  await page.getByRole("textbox", { name: "Title", exact: true }).fill(newTitle);
  await renamed;
  await page.goBack();
  await expect(page.getByRole("link", { name: newTitle, exact: true })).toBeVisible();
  expect(problems).toEqual([]);
});
