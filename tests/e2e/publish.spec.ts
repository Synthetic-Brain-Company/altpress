import { expect, test } from "@playwright/test";
import { expectAccessible, signInAsOwner, unique, watchProblems } from "./helpers";

test("the owner writes a post, publishes it, and a reader sees it", async ({ page, browser }) => {
  const problems = watchProblems(page);
  const title = unique("Browser test post");
  const words = unique("Words typed by the browser test");
  await signInAsOwner(page);

  await page.getByRole("button", { name: "New post" }).first().click();
  await expect(page).toHaveURL(/\/admin\/posts\/pst_/);
  // A new post must open ready to type in (it once opened read-only).
  await expect(page.getByText("the editor cannot show yet")).toHaveCount(0);
  await page.getByRole("textbox", { name: "Title", exact: true }).fill(title);
  await page.locator(".ProseMirror").click();
  await page.keyboard.type(words);
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await expectAccessible(page, "the post editor");

  await page.getByRole("button", { name: "Publish", exact: true }).click();
  await page.getByRole("button", { name: "Publish now" }).click();
  await expect(page.getByText(/Published|Live/).first()).toBeVisible();

  // A reader with no sign-in. Pages are kept at the edge for a few seconds, so look again.
  const reader = await browser.newContext({ ...test.info().project.use });
  const site = await reader.newPage();
  const readerProblems = watchProblems(site);
  await expect(async () => {
    await site.goto("/");
    await expect(site.getByText(title)).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 30_000 });
  await site.getByRole("link", { name: title }).first().click();
  await expect(site.getByRole("heading", { name: title })).toBeVisible();
  await expect(site.getByText(words)).toBeVisible();
  await expectAccessible(site, "a post page");
  const home = await site.request.get("/");
  expect(home.headers()["content-security-policy"]).toMatch(/^default-src 'none'/);
  expect(home.headers()["set-cookie"]).toBeUndefined();
  expect(readerProblems).toEqual([]);
  await reader.close();
  expect(problems).toEqual([]);
});

test("a reader sees a plain page for an address that does not exist", async ({ page }) => {
  const res = await page.goto("/no-such-post-anywhere");
  expect(res?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
  await expectAccessible(page, "the not found page");
});
