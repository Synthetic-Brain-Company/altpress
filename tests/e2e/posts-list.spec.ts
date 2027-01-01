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

  // The row menu has an Edit item that does the same thing.
  await page.goBack();
  await expect(page).toHaveURL(/\/admin\/posts$/);
  await page.getByRole("button", { name: `Actions for ${title}` }).click();
  await page.getByRole("menuitem", { name: "Edit" }).click();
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

// Each row has one small menu instead of four big buttons (docs/SCREENS.md, screen 5).
test("a row has one actions menu, with the tags as pills and no placeholder words", async ({
  page,
}) => {
  const problems = watchProblems(page);
  const title = unique("Row menu post");
  await signInAsOwner(page);
  const made = await page.request.post("/api/v1/posts", {
    data: { title, tags: ["Cities", "Money"] },
  });
  const post = (await made.json()) as { id: string; slug: string };
  await page.request.post(`/api/v1/posts/${post.id}/publish`, { data: {} });

  await page.goto("/admin/posts");
  const row = page.getByRole("row", { name: new RegExp(title) });
  await expect(row).toBeVisible();
  // The first tag is a pill, and the rest are counted.
  await expect(row.getByText("Cities", { exact: true })).toBeVisible();
  await expect(row.getByText("+1", { exact: true })).toBeVisible();
  // One button for the row, not a set of them.
  await expect(row.getByRole("button")).toHaveCount(1);

  await row.getByRole("button", { name: `Actions for ${title}` }).click();
  const menu = page.getByRole("menu");
  await expect(menu.getByRole("menuitem", { name: "Edit" })).toBeVisible();
  await expect(menu.getByRole("menuitem", { name: "View on the site" })).toBeVisible();
  await expect(menu.getByRole("menuitem", { name: "Take down" })).toBeVisible();
  await expect(menu.getByRole("menuitem", { name: "Delete" })).toBeVisible();

  // Take down asks first, and Cancel leaves the post as it was.
  await menu.getByRole("menuitem", { name: "Take down" }).click();
  await expect(row.getByRole("button", { name: "Cancel" })).toBeVisible();
  await row.getByRole("button", { name: "Cancel" }).click();
  await expect(row.getByText("Published", { exact: true })).toBeVisible();

  // Delete asks first too, and confirming moves the post to the trash.
  await row.getByRole("button", { name: `Actions for ${title}` }).click();
  await page.getByRole("menuitem", { name: "Delete" }).click();
  await row.getByRole("button", { name: "Delete now" }).click();
  await expect(page.getByRole("row", { name: new RegExp(title) })).toHaveCount(0);
  expect(problems).toEqual([]);
});

test("a draft row offers Publish in the menu and no View item", async ({ page }) => {
  const title = unique("Draft row menu");
  await signInAsOwner(page);
  await page.request.post("/api/v1/posts", { data: { title } });
  await page.goto("/admin/posts");
  const row = page.getByRole("row", { name: new RegExp(title) });
  await row.getByRole("button", { name: `Actions for ${title}` }).click();
  await expect(page.getByRole("menuitem", { name: "Publish" })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: "View on the site" })).toHaveCount(0);
  await expect(row.getByText("None", { exact: true })).toHaveCount(0);
});
