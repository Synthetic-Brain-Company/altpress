import { expect, type Page, test } from "@playwright/test";
import {
  expectAccessible,
  OWNER_EMAIL,
  outbox,
  signInAsOwner,
  unique,
  watchProblems,
} from "./helpers";

// The email preview screen (D-164): the post as readers get it, with the subject and preview text
// beside it, a phone and a desktop view, a dark mail app view, and a test email.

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

test("the preview shows the email, the subject saves, and the views switch", async ({ page }) => {
  const problems = watchProblems(page);
  const title = unique("Preview post");
  const words = unique("Words for the inbox");
  await signInAsOwner(page);
  const id = await makePost(page, title, words);

  await page.goto(`/admin/posts/${id}/email`);
  await expect(page.getByRole("heading", { name: "Email preview" })).toBeVisible();
  const frame = page.frameLocator('iframe[title="Email preview"]');
  await expect(frame.locator("p", { hasText: words })).toBeVisible();

  // Subject: blank means the title is used, and the inbox line shows what readers will see.
  const inbox = page.getByRole("status", { name: "Inbox line" });
  await expect(inbox).toContainText(title);
  const subject = page.getByLabel("Subject line");
  await subject.fill("A better subject");
  await expect(page.getByText(/16 characters\./)).toBeVisible();
  await subject.blur();
  await expect(inbox).toContainText("A better subject");
  const preview = page.getByLabel("Preview text");
  await preview.fill("A short hint for the inbox.");
  await preview.blur();
  await expect(inbox).toContainText("A short hint for the inbox.");
  await expect(
    frame.getByText("A short hint for the inbox.", { exact: false }).first(),
  ).toBeAttached();

  // Desktop and phone change the width of the frame.
  const box = page.locator('iframe[title="Email preview"]');
  await page.getByRole("button", { name: "Phone" }).click();
  await expect(page.getByRole("button", { name: "Phone" })).toHaveAttribute("aria-pressed", "true");
  const phoneWidth = (await box.boundingBox())?.width ?? 0;
  expect(phoneWidth).toBeLessThanOrEqual(380);
  await page.getByRole("button", { name: "Desktop" }).click();
  // On a phone screen the desktop view is cut to the screen, so it can only be as wide as it.
  const desktopWidth = (await box.boundingBox())?.width ?? 0;
  expect(desktopWidth).toBeGreaterThanOrEqual(phoneWidth);
  if ((page.viewportSize()?.width ?? 0) > 1000) expect(desktopWidth).toBeGreaterThan(500);

  // A dark mail app is shown as an approximation, and the screen says so.
  await page.getByRole("button", { name: "Dark mail app" }).click();
  await expect(page.getByRole("button", { name: "Dark mail app" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.getByText(/Mail apps change colours in their own way/)).toBeVisible();
  await expectAccessible(page, "the email preview");
  expect(problems).toEqual([]);
});

test("a test email goes to the writer's own address", async ({ page }) => {
  const title = unique("Test mail post");
  await signInAsOwner(page);
  const id = await makePost(page, title, "Words in the test mail.");
  await page.goto(`/admin/posts/${id}/email`);
  await page.getByRole("button", { name: "Send a test to me" }).click();
  await expect(page.getByText(/Test sent to your own address/)).toBeVisible();
  const mails = (await outbox(page)).filter((mail) => mail.subject.includes(title));
  expect(mails.map((mail) => mail.to)).toEqual([OWNER_EMAIL]);
});

test("the editor has a button that opens the preview with the latest words", async ({ page }) => {
  const title = unique("Editor to preview");
  const words = unique("Just typed words");
  await signInAsOwner(page);
  await page.getByRole("button", { name: "New post" }).first().click();
  await expect(page).toHaveURL(/\/admin\/posts\/pst_/);
  await page.getByRole("textbox", { name: "Title", exact: true }).fill(title);
  await page.locator(".ProseMirror").click();
  await page.keyboard.type(words);

  // No wait for "Saved": the button saves first, so the preview is never behind.
  await page.getByRole("button", { name: "Email preview" }).click();
  await expect(page).toHaveURL(/\/admin\/posts\/pst_.*\/email$/);
  await expect(
    page.frameLocator('iframe[title="Email preview"]').locator("p", { hasText: words }),
  ).toBeVisible();

  await page.getByRole("link", { name: "Back to the post" }).click();
  await expect(page).toHaveURL(/\/admin\/posts\/pst_[^/]*$/);
});
