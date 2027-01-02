import { expect, type Page, test } from "@playwright/test";
import { expectAccessible, signInAsOwner, watchProblems } from "./helpers";

// The email report of one sent issue (D-167). The API answers are mocked so the numbers are the
// same on every run. The API itself is tested in the worker tests.

const json = (body: unknown, status = 200) => ({
  status,
  contentType: "application/json",
  body: JSON.stringify(body),
});

const SENT = {
  id: "iss_mock000000000000000001",
  postId: "pst_mock000000000000000001",
  postTitle: "Who pays for the press?",
  status: "sent",
  scheduledFor: null,
  sentAt: "2027-01-02T10:00:00.000Z",
  recipientCount: 1200,
  failure: "",
  delivery: { delivered: 1180, bounced: 12, complained: 2 },
  clicks: { counted: 4, filtered: 1 },
  createdAt: "2027-01-02T09:00:00.000Z",
};

async function mockIssues(page: Page, report: Record<string, unknown> = SENT) {
  await page.route("**/api/v1/issues?*", (route) =>
    route.fulfill(json({ data: [SENT], nextCursor: null })),
  );
  await page.route("**/api/v1/issues/iss_mock*", (route) =>
    route.fulfill(
      json({
        data: {
          ...report,
          links: [
            { position: 1, url: "https://a.example.test/first-link", clicks: 3, filteredClicks: 1 },
            { position: 2, url: "https://b.example.test/second", clicks: 1, filteredClicks: 0 },
            { position: 3, url: "https://c.example.test/third", clicks: 0, filteredClicks: 0 },
          ],
        },
      }),
    ),
  );
}

test("a sent issue opens its report from the Newsletter page @desktop", async ({ page }) => {
  const problems = watchProblems(page);
  await signInAsOwner(page);
  await mockIssues(page);
  await page.goto("/admin/newsletter");
  await page.getByRole("link", { name: "View report for Who pays for the press?" }).click();
  await expect(page).toHaveURL(/\/admin\/newsletter\/iss_mock/);

  await expect(
    page.getByRole("heading", { name: "Who pays for the press?", level: 1 }),
  ).toBeVisible();
  const numbers = page.getByRole("listitem");
  await expect(numbers.filter({ hasText: "Sent to" })).toContainText("1,200");
  await expect(numbers.filter({ hasText: "Delivered" })).toContainText("1,180");
  await expect(numbers.filter({ hasText: "Bounced" })).toContainText("12");
  await expect(numbers.filter({ hasText: "Marked as spam" })).toContainText("2");
  await expect(numbers.filter({ hasText: "Verified clicks" })).toContainText(
    "1 more look like a mail scanner",
  );

  const rows = page.getByRole("row");
  await expect(rows.filter({ hasText: "a.example.test/first-link" })).toContainText("75%");
  await expect(rows.filter({ hasText: "b.example.test/second" })).toContainText("25%");
  await expect(rows.filter({ hasText: "c.example.test/third" })).toContainText("0%");

  await expect(page.getByRole("heading", { name: "Not counted yet" })).toBeVisible();
  await expect(page.getByText("How far people read")).toBeVisible();
  await expectAccessible(page, "the issue report");

  await page.getByRole("link", { name: "Back to newsletter" }).click();
  await expect(page).toHaveURL(/\/admin\/newsletter$/);
  expect(problems).toEqual([]);
});

test("an email that was not sent yet has a report page with no numbers", async ({ page }) => {
  await signInAsOwner(page);
  await mockIssues(page, { ...SENT, status: "queued", sentAt: null, recipientCount: null });
  await page.goto("/admin/newsletter/iss_mock000000000000000001");
  await expect(
    page.getByText("The numbers appear here once the email has been sent."),
  ).toBeVisible();
  await expect(page.getByText("Sent to")).toBeHidden();
  await expect(page.getByRole("heading", { name: "Links people clicked" })).toBeHidden();
});

test("a failed email shows why", async ({ page }) => {
  await signInAsOwner(page);
  await mockIssues(page, {
    ...SENT,
    status: "failed",
    failure: "Resend did not accept the email. Check your sending key and try again.",
  });
  await page.goto("/admin/newsletter/iss_mock000000000000000001");
  await expect(page.getByRole("alert")).toContainText("Resend did not accept the email.");
});

test("a report that cannot be loaded shows an error with a way to try again", async ({ page }) => {
  await signInAsOwner(page);
  await page.route("**/api/v1/issues/iss_mock*", (route) =>
    route.fulfill(
      json({ error: { code: "not_found", message: "No email has this ID.", field: null } }, 404),
    ),
  );
  await page.goto("/admin/newsletter/iss_mock000000000000000001");
  await expect(page.getByRole("alert")).toContainText("No email has this ID.");
  await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
  await expectAccessible(page, "the issue report error");
});

test("the Home card for the last send links to its report @desktop", async ({ page }) => {
  await signInAsOwner(page);
  await mockIssues(page);
  await page.goto("/admin/");
  await page.getByRole("link", { name: "View report" }).click();
  await expect(page).toHaveURL(/\/admin\/newsletter\/iss_mock/);
});
