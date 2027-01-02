import { expect, type Page, test } from "@playwright/test";
import { expectAccessible, signInAsOwner, watchProblems } from "./helpers";

// The dashboard on a phone (D-169). Below 1024 px the side menu is gone and a bar at the bottom
// leads to Home, Posts, Approvals and Readers, with "More" for everything else. Every journey
// here runs at a phone width in all four projects, so the desktop projects check it too.
test.use({ viewport: { width: 390, height: 844 } });

const PAGES = [
  ["Home", "/admin/"],
  ["Posts", "/admin/posts"],
  ["Approvals", "/admin/approvals"],
  ["Subscribers", "/admin/subscribers"],
  ["List health", "/admin/subscribers/health"],
  ["Newsletter", "/admin/newsletter"],
  ["Media", "/admin/media"],
  ["Agents", "/admin/agents"],
  ["Settings", "/admin/settings/publication"],
  ["Import and export", "/admin/data"],
  ["Activity log", "/admin/agents/activity"],
] as const;

const bar = (page: Page) => page.getByRole("navigation", { name: "Phone menu" });

test("the side menu is replaced by a bar at the bottom", async ({ page }) => {
  const problems = watchProblems(page);
  await signInAsOwner(page);
  await page.goto("/admin/");
  await expect(bar(page)).toBeVisible();
  // The side menu ("Main") is not on the screen.
  await expect(page.getByRole("navigation", { name: "Main", exact: true })).toBeHidden();
  for (const name of ["Home", "Posts", "Approvals", "Readers", "More"]) {
    await expect(
      bar(page).getByRole("link", { name }).or(bar(page).getByRole("button", { name })),
    ).toBeVisible();
  }
  await expectAccessible(page, "the phone home");
  expect(problems).toEqual([]);
});

test("every screen gets the whole width of the phone", async ({ page }) => {
  await signInAsOwner(page);
  for (const [name, path] of PAGES) {
    await page.goto(path);
    await expect(page.locator("main")).toBeVisible();
    const box = await page.locator("main").boundingBox();
    expect(
      box?.width ?? 0,
      `${name}: the page area is the width of the phone`,
    ).toBeGreaterThanOrEqual(385);
    // Nothing pushes the page sideways. A wide table or a row of tabs scrolls inside its own box.
    await page.waitForTimeout(800);
    const overflow = await page.evaluate(() => {
      const main = document.querySelector("main") as HTMLElement;
      return main.scrollWidth - main.clientWidth;
    });
    expect(overflow, `${name}: no sideways scroll`).toBeLessThanOrEqual(1);
  }
});

test("the bottom bar moves between screens and marks the one you are on", async ({ page }) => {
  await signInAsOwner(page);
  await page.goto("/admin/");
  await bar(page).getByRole("link", { name: "Posts" }).click();
  await expect(page).toHaveURL(/\/admin\/posts$/);
  await expect(bar(page).getByRole("link", { name: "Posts" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await bar(page).getByRole("link", { name: "Approvals" }).click();
  await expect(page).toHaveURL(/\/admin\/approvals$/);
  await bar(page).getByRole("link", { name: "Readers" }).click();
  await expect(page).toHaveURL(/\/admin\/subscribers$/);
  await bar(page).getByRole("link", { name: "Home" }).click();
  await expect(page).toHaveURL(/\/admin\/$/);
});

test("More opens the full menu, a choice goes there and closes it", async ({ page }) => {
  await signInAsOwner(page);
  await page.goto("/admin/");
  await bar(page).getByRole("button", { name: "More" }).click();
  const sheet = page.getByRole("dialog", { name: "Menu" });
  await expect(sheet).toBeVisible();
  for (const name of ["Newsletter", "Media", "Agents", "Import and export", "Settings"]) {
    await expect(sheet.getByRole("link", { name })).toBeVisible();
  }
  await expectAccessible(page, "the phone menu");
  await sheet.getByRole("link", { name: "Settings" }).click();
  await expect(page).toHaveURL(/\/admin\/settings/);
  await expect(sheet).toBeHidden();
});

test("Escape closes the menu and puts focus back on More", async ({ page }) => {
  await signInAsOwner(page);
  await page.goto("/admin/");
  const more = bar(page).getByRole("button", { name: "More" });
  await more.click();
  await expect(page.getByRole("dialog", { name: "Menu" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "Menu" })).toBeHidden();
  await expect(more).toBeFocused();
});

test("an approval card keeps Approve where the thumb rests", async ({ page }) => {
  await signInAsOwner(page);
  await page.route("**/api/v1/approvals?*", (route) =>
    route.fulfill({
      json: {
        data: [
          {
            id: "apr_mock000000000000000001",
            kind: "issues.send",
            title: "Issue 13: rent, gold and the RBI",
            status: "waiting",
            targetType: "issue",
            targetId: "iss_mock000000000000000001",
            requestedBy: { type: "agent_key", id: "key_mock", name: "Newsletter agent" },
            scheduledFor: null,
            decidedAt: null,
            createdAt: new Date(Date.now() - 8 * 60_000).toISOString(),
            willHappen: "Sends to 4,210 readers on Tue 23 Dec, 7:00 AM.",
            preview: "Hi, it's Kavya. Three things moved money in India this month.",
          },
        ],
        counts: { waiting: 1 },
        nextCursor: null,
      },
    }),
  );
  await page.goto("/admin/approvals");
  const approve = page.getByRole("button", { name: /^Approve and send/ }).first();
  await expect(approve).toBeVisible();
  const reject = page.getByRole("button", { name: /^Reject/ });
  const a = await approve.boundingBox();
  const r = await reject.boundingBox();
  expect(a && r && a.x > r.x, "Approve is to the right of Reject").toBe(true);
  // The card is fully on the screen, not pushed off to the side.
  expect((a?.x ?? 0) + (a?.width ?? 0)).toBeLessThanOrEqual(390);
  // The key hints mean nothing on a phone.
  await expect(page.getByText("to move ·")).toBeHidden();
});
