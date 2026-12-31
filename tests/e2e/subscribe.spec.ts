import { expect, test } from "@playwright/test";
import { expectAccessible, linkFromMail, unique } from "./helpers";

test("a reader subscribes, confirms from the email, and is told it worked", async ({ page }) => {
  const email = `${unique("reader").replaceAll(" ", "")}@example.test`;
  await page.goto("/");
  await expectAccessible(page, "the home page");
  await page.getByLabel(/email/i).first().fill(email);
  await page
    .getByRole("button", { name: /subscribe/i })
    .first()
    .click();
  await expect(page.getByText("Check your email")).toBeVisible();

  const link = await linkFromMail(page, email, "/confirm/");
  await page.goto(link);
  await expectAccessible(page, "the confirm page");
  await page
    .getByRole("button", { name: /confirm|yes|subscribe/i })
    .first()
    .click();
  await expect(page.getByText(/subscribed|confirmed|thank/i).first()).toBeVisible();
});
