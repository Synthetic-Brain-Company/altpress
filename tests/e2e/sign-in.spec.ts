import { expect, test } from "@playwright/test";
import { expectAccessible, OWNER_EMAIL, signInAsOwner, watchProblems } from "./helpers";

test("the owner signs in with a magic link and reaches the home screen", async ({ page }) => {
  const problems = watchProblems(page);
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/admin\/sign-in/);
  await expect(page.getByRole("heading", { name: /Sign in to/ })).toBeVisible();
  await expectAccessible(page, "the sign-in screen");
  await signInAsOwner(page);
  await expect(page).toHaveURL(/\/admin\/?$/);
  await expectAccessible(page, "the home screen");
  expect(problems).toEqual([]);
});

test("the sign-in form works with the keyboard alone", async ({ page }) => {
  await page.goto("/admin/sign-in");
  await page.getByLabel("Email").focus();
  await page.keyboard.type(OWNER_EMAIL);
  await page.keyboard.press("Enter");
  await expect(page.getByText("Check your email")).toBeVisible();
});

test("a stranger who opens the dashboard is sent to sign in, and the API says so", async ({
  page,
}) => {
  await page.goto("/admin/posts");
  await expect(page).toHaveURL(/\/admin\/sign-in/);
  const res = await page.request.get("/api/v1/posts");
  expect(res.status()).toBe(401);
});
