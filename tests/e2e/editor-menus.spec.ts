import { expect, type Page, test } from "@playwright/test";
import { signInAsOwner, watchProblems } from "./helpers";

// The editor had a toolbar at the top and nothing else. The screens file shows a "/" menu for
// blocks, and a writer expects a small menu to appear over selected words.

async function newPost(page: Page) {
  await signInAsOwner(page);
  await page.getByRole("button", { name: "New post" }).first().click();
  await expect(page).toHaveURL(/\/admin\/posts\/pst_/);
  const text = page.locator('.ProseMirror[contenteditable="true"]');
  await expect(text).toBeVisible();
  await text.click();
  return page.locator(".ProseMirror");
}

test("typing a slash on an empty line opens the block menu, and a block can be chosen", async ({
  page,
}) => {
  const problems = watchProblems(page);
  const text = await newPost(page);

  await page.keyboard.type("/");
  const menu = page.getByRole("listbox", { name: "Blocks" });
  await expect(menu).toBeVisible();
  await expect(menu.getByRole("option")).toHaveCount(11);

  // Typing narrows the list. Arrow keys move, Enter chooses, and the typed "/head" is removed.
  await page.keyboard.type("head");
  await expect(menu.getByRole("option")).toHaveCount(2);
  await expect(menu.getByRole("option").first()).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("ArrowDown");
  await expect(menu.getByRole("option").nth(1)).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("Enter");
  await expect(menu).toHaveCount(0);
  await expect(text.locator("h3")).toHaveCount(1);
  await expect(text).not.toContainText("/head");

  // A mouse click chooses too.
  await page.keyboard.press("Enter");
  await page.keyboard.type("/div");
  await expect(menu.getByRole("option")).toHaveCount(1);
  await menu.getByRole("option", { name: /Divider/ }).click();
  await expect(text.locator("hr")).toHaveCount(1);
  expect(problems).toEqual([]);
});

test("the block menu stays shut in the middle of a line, and Escape closes it", async ({
  page,
}) => {
  const text = await newPost(page);
  const menu = page.getByRole("listbox", { name: "Blocks" });

  await page.keyboard.type("Half is 1/2");
  await expect(menu).toHaveCount(0);

  await page.keyboard.press("Enter");
  await page.keyboard.type("/");
  await expect(menu).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  // The slash is still there: nothing was chosen.
  await expect(text).toContainText("/");

  // A list opens and the typed command is replaced by it.
  await page.keyboard.press("Backspace");
  await page.keyboard.type("/bull");
  await page.keyboard.press("Enter");
  await expect(text.locator("ul li")).toHaveCount(1);
});

test("selected words get a small menu with the text styles", async ({ page }) => {
  const text = await newPost(page);
  await page.keyboard.type("Read\ndocs\ntoday");
  const bubble = page.getByRole("toolbar", { name: "Selected text" });
  await expect(bubble).toBeHidden();

  await text.locator("p").nth(1).click({ clickCount: 3 });
  await expect(bubble).toBeVisible();
  await bubble.getByRole("button", { name: "Bold" }).click();
  await expect(text.locator("strong")).toHaveText("docs");
  await expect(bubble.getByRole("button", { name: "Bold" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );

  // The Link button in it opens the link box, as in the toolbar.
  await bubble.getByRole("button", { name: "Link" }).click();
  await expect(page.getByRole("textbox", { name: "Link address" })).toBeFocused();
  await page.keyboard.press("Escape");

  // With the cursor only placed, the menu goes away.
  // (The last line: the menu floats over the line above the selection and could cover the first.)
  await text.locator("p").last().click();
  await expect(bubble).toBeHidden();
});
