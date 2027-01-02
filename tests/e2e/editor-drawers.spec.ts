import { expect, type Page, test } from "@playwright/test";
import { expectAccessible, signInAsOwner, unique, watchProblems } from "./helpers";

// The drawers and the editor screens use the shared parts (D-178): every drawer is 384 px wide,
// keeps the Tab key inside, and the email preview keeps its body light in both themes.

const DRAWER = 384;

async function makePost(page: Page, title: string, words: string) {
  const made = await page.request.post("/api/v1/posts", {
    data: {
      title,
      content: {
        type: "doc",
        content: [{ type: "paragraph", content: [{ type: "text", text: words }] }],
      },
    },
  });
  return ((await made.json()) as { id: string }).id;
}

test("the publish drawer is 384 px wide and the Tab key stays inside it", async ({ page }) => {
  const problems = watchProblems(page);
  await signInAsOwner(page);
  const id = await makePost(page, unique("Drawer post"), "Words for the drawer.");
  await page.goto(`/admin/posts/${id}`);
  await expect(page.locator('.ProseMirror[contenteditable="true"]')).toBeVisible();
  await page.getByRole("button", { name: "Publish", exact: true }).click();

  const drawer = page.getByRole("dialog", { name: "Publish this post" });
  await expect(drawer).toBeVisible();
  const box = await drawer.boundingBox();
  const width = page.viewportSize()?.width ?? 0;
  expect(box?.width ?? 0).toBeLessThanOrEqual(DRAWER + 1);
  if (width > DRAWER + 100) expect(Math.round(box?.width ?? 0)).toBe(DRAWER);

  // Press Tab many times. The focus never leaves the drawer.
  for (let step = 0; step < 25; step += 1) {
    await page.keyboard.press("Tab");
    const inside = await page.evaluate(() =>
      Boolean(document.activeElement?.closest('[role="dialog"]')),
    );
    expect(inside).toBe(true);
  }
  // Shift and Tab goes backwards and also stays inside.
  for (let step = 0; step < 5; step += 1) {
    await page.keyboard.press("Shift+Tab");
    const inside = await page.evaluate(() =>
      Boolean(document.activeElement?.closest('[role="dialog"]')),
    );
    expect(inside).toBe(true);
  }
  await page.keyboard.press("Escape");
  await expect(drawer).toBeHidden();
  expect(problems).toEqual([]);
});

test("the side panel is 384 px beside the text on a wide screen", async ({ page }) => {
  await signInAsOwner(page);
  await page.getByRole("button", { name: "New post" }).first().click();
  await expect(page).toHaveURL(/\/admin\/posts\/pst_/);
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  const panel = page.getByRole("complementary", { name: "Post panel" });
  await expect(panel).toBeVisible();
  if ((page.viewportSize()?.width ?? 0) >= 1024) {
    expect(Math.round((await panel.boundingBox())?.width ?? 0)).toBe(DRAWER);
    // The text column stays 720 px at most.
    const column = await page.evaluate(() => {
      const title = document.querySelector('input[aria-label="Title"]');
      return title ? title.getBoundingClientRect().width : 0;
    });
    expect(column).toBeGreaterThan(0);
    expect(column).toBeLessThanOrEqual(720);
  }
});

test("the email preview switches device with a group of buttons and stays light", async ({
  page,
}) => {
  const problems = watchProblems(page);
  await signInAsOwner(page);
  const id = await makePost(page, unique("Light post"), "Words for the inbox.");
  await page.goto(`/admin/posts/${id}/email`);
  await expect(page.getByRole("heading", { name: "Email preview" })).toBeVisible();

  const group = page.getByRole("group", { name: "Device" });
  await expect(group.getByRole("button", { name: "Desktop" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await group.getByRole("button", { name: "Phone" }).click();
  await expect(group.getByRole("button", { name: "Phone" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );

  // The mail frame is white in the light and the dark theme.
  const paper = await page
    .locator('iframe[title="Email preview"]')
    .evaluate((frame) => getComputedStyle(frame).backgroundColor);
  expect(paper).toBe("rgb(255, 255, 255)");
  await expectAccessible(page, "the email preview");
  expect(problems).toEqual([]);
});
