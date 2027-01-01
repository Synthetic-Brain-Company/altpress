import { expect, type Page, test } from "@playwright/test";
import { signInAsOwner, watchProblems } from "./helpers";

// The editor had bold, italic, headings, lists and a quote, and nothing else. A writer could not
// add a link. Tiptap already had links, underline, strike and code; only the buttons were missing.

async function newPostWithText(page: Page, words: string) {
  await signInAsOwner(page);
  await page.getByRole("button", { name: "New post" }).first().click();
  await expect(page).toHaveURL(/\/admin\/posts\/pst_/);
  // The editor must be ready to type in, or the words are lost.
  const text = page.locator('.ProseMirror[contenteditable="true"]');
  await expect(text).toBeVisible();
  await text.click();
  await page.keyboard.type(words);
  await expect(text).toContainText(words.split("\n")[0] ?? words);
}

/** Selects the whole text of one line with a triple click, so the editor sees it at once. */
async function selectLine(page: Page, index: number) {
  await page.locator(".ProseMirror p").nth(index).click({ clickCount: 3 });
}

const saved = (page: Page) =>
  page.waitForResponse(
    (response) =>
      response.request().method() === "PATCH" && /\/api\/v1\/posts\/pst_/.test(response.url()),
  );

test("a writer adds a link to selected words, edits it, and removes it", async ({ page }) => {
  const problems = watchProblems(page);
  await newPostWithText(page, "Read\ndocs\ntoday");
  const text = page.locator(".ProseMirror");

  // Select "docs" and add a link. A bare site name gets https:// in front.
  await selectLine(page, 1);
  await page.getByRole("button", { name: "Link", exact: true }).click();
  const address = page.getByRole("textbox", { name: "Link address" });
  await expect(address).toBeFocused();
  const firstSave = saved(page);
  await address.fill("example.com/docs");
  await address.press("Enter");
  await expect(text.locator('a[href="https://example.com/docs"]')).toHaveText("docs");
  await firstSave;

  // The link is still there after a reload.
  await page.reload();
  await expect(page.locator('.ProseMirror a[href="https://example.com/docs"]')).toHaveText("docs");

  // Put the cursor inside the link and change its address with the keyboard (Ctrl K).
  await page.locator(".ProseMirror a").click();
  await page.keyboard.press("ControlOrMeta+k");
  const again = page.getByRole("textbox", { name: "Link address" });
  await expect(again).toHaveValue("https://example.com/docs");
  const secondSave = saved(page);
  await again.fill("https://example.org/new");
  await again.press("Enter");
  await expect(page.locator('.ProseMirror a[href="https://example.org/new"]')).toHaveText("docs");
  await secondSave;

  // Remove the link. The words stay.
  await page.locator(".ProseMirror a").click();
  await page.getByRole("button", { name: "Link", exact: true }).click();
  const removed = saved(page);
  await page.getByRole("button", { name: "Remove link" }).click();
  await expect(page.locator(".ProseMirror a")).toHaveCount(0);
  await expect(page.locator(".ProseMirror")).toContainText("docs");
  await removed;
  expect(problems).toEqual([]);
});

test("a link address that cannot be used is refused with a reason", async ({ page }) => {
  await newPostWithText(page, "Read\ndocs\ntoday");
  await selectLine(page, 1);
  await page.getByRole("button", { name: "Link", exact: true }).click();
  const address = page.getByRole("textbox", { name: "Link address" });
  await address.fill("javascript:alert(1)");
  await address.press("Enter");
  await expect(page.getByRole("alert")).toContainText("This address cannot be used");
  await expect(page.locator(".ProseMirror a")).toHaveCount(0);

  // Escape closes the box and puts the cursor back in the text.
  await address.press("Escape");
  await expect(address).toHaveCount(0);
  await expect(page.locator(".ProseMirror")).toBeFocused();
});

test("underline, strike, inline code, a divider, clear formatting, undo and redo work", async ({
  page,
}) => {
  // One word on each line, so each can be selected on its own.
  await newPostWithText(page, "Read\nthe\ndocs");
  const text = page.locator(".ProseMirror");

  await selectLine(page, 0);
  await page.getByRole("button", { name: "Underline" }).click();
  await expect(text.locator("u")).toHaveText("Read");

  await selectLine(page, 1);
  await page.getByRole("button", { name: "Strikethrough" }).click();
  await expect(text.locator("s")).toHaveText("the");

  await selectLine(page, 2);
  await page.getByRole("button", { name: "Code", exact: true }).click();
  await expect(text.locator("code")).toHaveText("docs");

  // Clear formatting takes the three marks off everything that is selected.
  await page.keyboard.press("ControlOrMeta+a");
  await expect
    .poll(() => page.evaluate(() => window.getSelection()?.toString() ?? ""))
    .toContain("docs");
  await page.getByRole("button", { name: "Clear formatting" }).click();
  await expect(text.locator("u, s, code")).toHaveCount(0);

  // Undo brings them back, redo takes them off again.
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(text.locator("u")).toHaveText("Read");
  await page.getByRole("button", { name: "Redo" }).click();
  await expect(text.locator("u")).toHaveCount(0);

  await text.locator("p").last().click();
  await page.keyboard.press("End");
  await page.getByRole("button", { name: "Divider" }).click();
  await expect(text.locator("hr")).toHaveCount(1);
});
