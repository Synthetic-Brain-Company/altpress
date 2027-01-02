import { expect, test } from "@playwright/test";
import { signInAsOwner, watchProblems } from "./helpers";

// Small fixes to how the dashboard looks and reads (D-181). Each test fails without its fix.

test.describe("on a desktop", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test("the editor keeps its tools and Publish on one row", async ({ page }) => {
    const problems = watchProblems(page);
    await signInAsOwner(page);
    await page.goto("/admin/posts");
    await page.getByRole("button", { name: "New post" }).first().click();
    const settings = page.getByRole("button", { name: "Settings", exact: true });
    const publish = page.getByRole("button", { name: "Publish", exact: true });
    await expect(publish).toBeVisible();
    const a = await settings.boundingBox();
    const b = await publish.boundingBox();
    const centre = (box: typeof a) => (box?.y ?? 0) + (box?.height ?? 0) / 2;
    expect(Math.abs(centre(a) - centre(b))).toBeLessThan(6);
    expect(problems).toEqual([]);
  });
});

test("Email sending does not name the API key twice", async ({ page }) => {
  await signInAsOwner(page);
  await page.goto("/admin/settings/email");
  await expect(page.getByText("API key", { exact: true })).toHaveCount(1);
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("the open Settings tab is scrolled fully into view", async ({ page }) => {
    await signInAsOwner(page);
    await page.goto("/admin/settings/email");
    const nav = page.getByRole("navigation", { name: "Settings" });
    const open = nav.locator("[aria-current]");
    await expect(open).toBeVisible();
    const box = await open.boundingBox();
    const frame = await nav.boundingBox();
    const right = (b: typeof box) => (b?.x ?? 0) + (b?.width ?? 0);
    expect(right(box)).toBeLessThanOrEqual(right(frame) + 1);
  });
});
