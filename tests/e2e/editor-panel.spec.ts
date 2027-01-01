import { expect, test } from "@playwright/test";
import { expectAccessible, signInAsOwner, unique, watchProblems } from "./helpers";

// The editor's side panel (D-165): one panel with three tabs, Post, Research and SEO. It sits
// beside the text, so the writer can keep typing while it is open.

const wide = (page: import("@playwright/test").Page) => (page.viewportSize()?.width ?? 0) >= 1024;

async function newPost(page: import("@playwright/test").Page) {
  await page.getByRole("button", { name: "New post" }).first().click();
  await expect(page).toHaveURL(/\/admin\/posts\/pst_/);
}

test("the panel has three tabs and the word count follows the text", async ({ page }) => {
  const problems = watchProblems(page);
  await signInAsOwner(page);
  await newPost(page);

  await page.getByRole("button", { name: "Settings", exact: true }).click();
  const panel = page.getByRole("complementary", { name: "Post panel" });
  await expect(panel).toBeVisible();
  const tabs = panel.getByRole("tab");
  await expect(tabs).toHaveText(["Post", "Research", "SEO"]);
  await expect(panel.getByRole("tab", { name: "Post" })).toHaveAttribute("aria-selected", "true");
  await expect(panel.getByText("0 words")).toBeVisible();

  // On a wide screen the panel is not a pop-up: the text stays usable, and the count follows it.
  // On a phone it covers the text, so only the count at the start is checked there.
  if (wide(page)) {
    await page.locator(".ProseMirror").click();
    await page.keyboard.type("One two three four five.");
    await expect(panel.getByText("5 words · 1 min read")).toBeVisible();
  }
  await expect(panel.getByPlaceholder("Add a tag")).toBeVisible();

  await panel.getByRole("tab", { name: "SEO" }).click();
  await expect(panel.getByRole("tab", { name: "SEO" })).toHaveAttribute("aria-selected", "true");
  await expect(panel.getByLabel("Search title")).toBeVisible();
  await expect(panel.getByLabel("Subject line")).toBeVisible();
  await expect(panel.getByPlaceholder("Add a tag")).toBeHidden();

  await panel.getByRole("tab", { name: "Research" }).click();
  await expect(panel.getByText("Pick a pack to put its confirmed facts")).toBeVisible();

  await expectAccessible(page, "the editor side panel");
  await panel.getByRole("button", { name: "Close panel" }).click();
  await expect(panel).toBeHidden();
  expect(problems).toEqual([]);
});

test("tabs move with the arrow keys, and the Research button opens its tab", async ({ page }) => {
  await signInAsOwner(page);
  await newPost(page);
  await page.getByRole("button", { name: "Research", exact: true }).click();
  const panel = page.getByRole("complementary", { name: "Post panel" });
  await expect(panel.getByRole("tab", { name: "Research" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await panel.getByRole("tab", { name: "Research" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(panel.getByRole("tab", { name: "SEO" })).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("ArrowLeft");
  await expect(panel.getByRole("tab", { name: "Post" })).toHaveAttribute("aria-selected", "true");

  // The same button closes its own tab. On a phone the panel covers the buttons, so use its own.
  if (wide(page)) await page.getByRole("button", { name: "Settings", exact: true }).click();
  else await panel.getByRole("button", { name: "Close panel" }).click();
  await expect(panel).toBeHidden();
});

test("what is typed in the panel is saved, and kept when the tab changes", async ({ page }) => {
  await signInAsOwner(page);
  await newPost(page);
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  const panel = page.getByRole("complementary", { name: "Post panel" });
  const tag = unique("tag").toLowerCase();
  await panel.getByPlaceholder("Add a tag").fill(tag);
  await panel.getByPlaceholder("Add a tag").press("Enter");
  await expect(panel.getByText(tag)).toBeVisible();

  await panel.getByRole("tab", { name: "SEO" }).click();
  await panel.getByLabel("Search title").fill("A search title");
  await panel.getByLabel("Search title").blur();
  await panel.getByRole("tab", { name: "Post" }).click();
  await expect(panel.getByText(tag)).toBeVisible();
  await panel.getByRole("tab", { name: "SEO" }).click();
  await expect(panel.getByLabel("Search title")).toHaveValue("A search title");
});

test("on a phone the panel fills the screen and closes", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await signInAsOwner(page);
  await newPost(page);
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  const panel = page.getByRole("complementary", { name: "Post panel" });
  await expect(panel).toBeVisible();
  const box = await panel.boundingBox();
  expect(box?.width ?? 0).toBeGreaterThanOrEqual(380);
  await panel.getByRole("button", { name: "Close panel" }).click();
  await expect(panel).toBeHidden();
});
