import { expect, test } from "@playwright/test";
import { signInAsOwner, watchProblems } from "./helpers";

// D-142 in a real browser: the content policy must let Google's start-up script run, and must
// keep blocking everything else. Only the Google Analytics ID is tested here, because the Tag
// Manager and own code boxes are being hidden before launch.

test("a Google ID alone pins one start-up script and nothing wider @desktop", async ({
  page,
  browser,
}) => {
  await signInAsOwner(page);
  await page.goto("/admin/settings/code");
  await page.getByLabel("Google Analytics ID").fill("G-E2ETEST02");
  await page.getByRole("button", { name: "Save site code" }).click();
  await expect(page.getByText("Saved.")).toBeVisible();
  try {
    const reader = await browser.newContext({ ...test.info().project.use });
    const site = await reader.newPage();
    const problems = watchProblems(site);
    let policy = "";
    await expect(async () => {
      const res = await site.goto("/");
      policy = res?.headers()["content-security-policy"] ?? "";
      // Every page now names the site stats script by its hash, so wait for the Google policy itself.
      expect(policy).toContain("'strict-dynamic'");
      expect(policy).toContain("'sha256-");
    }).toPass({ timeout: 30_000 });
    expect(policy).not.toContain("script-src 'unsafe-inline'");
    // The pinned script was allowed to run: it set up the data layer.
    expect(
      await site.evaluate(() => Array.isArray((window as { dataLayer?: unknown }).dataLayer)),
    ).toBe(true);
    expect(problems).toEqual([]);
    await reader.close();
  } finally {
    await page.goto("/admin/settings/code");
    await page.getByLabel("Google Analytics ID").fill("");
    await page.getByRole("button", { name: "Save site code" }).click();
    await expect(page.getByText("Saved.")).toBeVisible();
  }
});

test("a wrong Google ID is refused with a plain message", async ({ page }) => {
  await signInAsOwner(page);
  await page.goto("/admin/settings/code");
  await page.getByLabel("Google Analytics ID").fill("UA-1234-1");
  await expect(page.getByText("looks like G-ABC123XYZ")).toBeVisible();
  await expect(page.getByRole("button", { name: "Save site code" })).toBeDisabled();
});
