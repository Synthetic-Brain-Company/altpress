import { expect, type Page, test } from "@playwright/test";
import { expectAccessible, signInAsOwner, unique, watchProblems } from "./helpers";

// Task lists, tables and callouts (D-160): a writer adds them from the "/" menu, edits them, and a
// reader sees them on the published page.

async function newPost(page: Page) {
  await signInAsOwner(page);
  await page.getByRole("button", { name: "New post" }).first().click();
  await expect(page).toHaveURL(/\/admin\/posts\/pst_/);
  const editable = page.locator('.ProseMirror[contenteditable="true"]');
  await expect(editable).toBeVisible();
  await editable.click();
  return page.locator(".ProseMirror");
}

async function choose(page: Page, command: string) {
  await page.keyboard.type(command);
  await expect(page.getByRole("listbox", { name: "Blocks" })).toBeVisible();
  await page.keyboard.press("Enter");
}

test("a task list can be added and ticked", async ({ page }) => {
  const problems = watchProblems(page);
  const text = await newPost(page);
  await choose(page, "/task");
  await page.keyboard.type("Write the post");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Send the letter");

  const items = text.locator('ul[data-type="taskList"] > li[data-checked]');
  await expect(items).toHaveCount(2);
  await expect(items.first().locator("input[type=checkbox]")).not.toBeChecked();
  await items.first().locator("input[type=checkbox]").check();
  await expect(items.first()).toHaveAttribute("data-checked", "true");
  expect(problems).toEqual([]);
});

test("a table can be added, grown and removed", async ({ page }) => {
  const text = await newPost(page);
  await choose(page, "/table");
  await expect(text.locator("table")).toHaveCount(1);
  await expect(text.locator("tr")).toHaveCount(3);
  await expect(text.locator("th")).toHaveCount(3);

  // The cursor is in the first cell, so the table controls show.
  const controls = page.getByRole("group", { name: "Table" });
  await expect(controls).toBeVisible();
  await page.keyboard.type("Plan");
  await controls.getByRole("button", { name: "Add row below" }).click();
  await expect(text.locator("tr")).toHaveCount(4);
  await controls.getByRole("button", { name: "Add column right" }).click();
  await expect(text.locator("tr").first().locator("th")).toHaveCount(4);
  await controls.getByRole("button", { name: "Delete row" }).click();
  await expect(text.locator("tr")).toHaveCount(3);

  await controls.getByRole("button", { name: "Delete table" }).click();
  await expect(text.locator("table")).toHaveCount(0);
  await expect(controls).toBeHidden();
});

test("a callout can be added and its tone changed", async ({ page }) => {
  const text = await newPost(page);
  await choose(page, "/callout");
  await page.keyboard.type("Back up before you import.");
  await expect(text.locator('aside[data-callout="note"]')).toContainText("Back up");

  const controls = page.getByRole("group", { name: "Callout" });
  await expect(controls).toBeVisible();
  await controls.getByRole("button", { name: "Warning" }).click();
  await expect(text.locator('aside[data-callout="warning"]')).toHaveCount(1);
  await expect(controls.getByRole("button", { name: "Warning" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );

  await controls.getByRole("button", { name: "Remove callout" }).click();
  await expect(text.locator("aside")).toHaveCount(0);
  await expect(text).toContainText("Back up before you import.");
});

test("the three blocks are kept, and a reader sees them on the published page", async ({
  page,
  browser,
}) => {
  const problems = watchProblems(page);
  const title = unique("Blocks post");
  const text = await newPost(page);
  await page.getByRole("textbox", { name: "Title", exact: true }).fill(title);
  await text.click();
  await choose(page, "/task");
  await page.keyboard.type("Write the post");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await choose(page, "/table");
  await page.keyboard.type("Plan");
  // Leave the table with the arrow keys, then add a callout after it.
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.press("Enter");
  await choose(page, "/callout");
  await page.keyboard.type("Back up first.");
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await expectAccessible(page, "the post editor with the new blocks");

  await page.getByRole("button", { name: "Publish", exact: true }).click();
  await page.getByRole("button", { name: "Publish now" }).click();
  await expect(page.getByText(/Published|Live/).first()).toBeVisible();

  const reader = await browser.newContext({ ...test.info().project.use });
  const site = await reader.newPage();
  await expect(async () => {
    await site.goto("/");
    await expect(site.getByText(title)).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 30_000 });
  await site.getByRole("link", { name: title }).first().click();
  await expect(site.locator("ul[data-task-list]")).toContainText("Write the post");
  await expect(site.locator("table th").first()).toHaveText("Plan");
  await expect(site.locator('aside[data-callout="note"]')).toContainText("Back up first.");
  await expectAccessible(site, "a post page with a task list, a table and a callout");
  await reader.close();
  expect(problems).toEqual([]);
});
