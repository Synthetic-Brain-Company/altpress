import { expect, test } from "@playwright/test";
import { expectAccessible, signInAsOwner, watchProblems } from "./helpers";

// Home shows the reader numbers and the last send (D-163). The readers of the shared test site
// depend on other journeys, so the answers are set here.

test("Home shows subscribers, the last send and its delivery numbers", async ({ page }) => {
  const problems = watchProblems(page);
  await page.route("**/api/v1/subscribers/count", (route) =>
    route.fulfill({
      json: {
        total: 4222,
        byStatus: { confirmed: 4210, pending: 12, unsubscribed: 0, bounced: 0, complained: 0 },
      },
    }),
  );
  await page.route(/\/api\/v1\/issues\?/, (route) =>
    route.fulfill({
      json: {
        data: [
          {
            id: "iss_home",
            postId: "pst_home",
            postTitle: "Why rents jump every March",
            status: "sent",
            scheduledFor: null,
            sentAt: "2026-12-09T07:00:00Z",
            recipientCount: 4180,
            failure: "",
            delivery: { delivered: 4168, bounced: 3, complained: 1 },
            clicks: { counted: 612, filtered: 40 },
            createdAt: "2026-12-08T10:00:00Z",
          },
        ],
        nextCursor: null,
      },
    }),
  );
  await signInAsOwner(page);

  // Words only the tiles have: the sidebar also has a "Subscribers" link.
  await expect(page.getByText("4,210", { exact: true })).toBeVisible();
  await expect(page.getByText("12 waiting to confirm")).toBeVisible();
  await expect(page.getByText("99.7%", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("3 bounced, 1 marked as spam")).toBeVisible();

  const card = page.getByRole("region", { name: "Last send: Why rents jump every March" });
  await expect(card).toBeVisible();
  await expect(card.getByText(/to 4,180 readers/)).toBeVisible();
  await expect(card.getByText("4,168")).toBeVisible();
  await expect(card.getByText("612")).toBeVisible();
  await expect(card.getByText(/40 more clicks look like a mail scanner/)).toBeVisible();
  await expectAccessible(page, "Home with reader numbers");
  expect(problems).toEqual([]);
});

test("Home says so when nothing was sent yet", async ({ page }) => {
  await page.route("**/api/v1/subscribers/count", (route) =>
    route.fulfill({
      json: {
        total: 1,
        byStatus: { confirmed: 1, pending: 0, unsubscribed: 0, bounced: 0, complained: 0 },
      },
    }),
  );
  await page.route(/\/api\/v1\/issues\?/, (route) =>
    route.fulfill({ json: { data: [], nextCursor: null } }),
  );
  await signInAsOwner(page);
  await expect(page.getByText("Nothing sent yet")).toBeVisible();
  await expect(page.getByText(/^Last send:/)).toHaveCount(0);
});

test("Home leaves the reader numbers out when the person cannot see readers", async ({ page }) => {
  await page.route("**/api/v1/subscribers/count", (route) =>
    route.fulfill({
      status: 404,
      json: { error: { code: "not_found", message: "Not found.", field: null } },
    }),
  );
  await page.route(/\/api\/v1\/issues\?/, (route) =>
    route.fulfill({
      status: 404,
      json: { error: { code: "not_found", message: "Not found.", field: null } },
    }),
  );
  await signInAsOwner(page);
  await expect(page.getByText("Waiting for your OK")).toBeVisible();
  await expect(page.getByText("waiting to confirm")).toHaveCount(0);
  await expect(page.getByText("Delivered, last send")).toHaveCount(0);
});
