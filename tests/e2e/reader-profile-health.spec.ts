import { expect, type Page, test } from "@playwright/test";
import { expectAccessible, signInAsOwner, watchProblems } from "./helpers";

// The reader profile drawer and the List health screen (D-166). The list and the counts are
// mocked so the numbers are the same on every run. The API itself is tested in the worker tests.

const json = (body: unknown) => ({
  status: 200,
  contentType: "application/json",
  body: JSON.stringify(body),
});

const READER = {
  id: "sub_mock000000000000000001",
  email: "maya@example.test",
  status: "confirmed",
  source: "site",
  joinedAt: "2027-01-02T10:00:00.000Z",
  confirmedAt: "2027-01-02T10:05:00.000Z",
  readingInsights: true,
};

async function mockReaders(page: Page) {
  await page.route("**/api/v1/subscribers?*", (route) =>
    route.fulfill(json({ data: [READER], nextCursor: null })),
  );
  await page.route("**/api/v1/subscribers/sub_mock*", (route) =>
    route.fulfill(
      json({
        data: {
          ...READER,
          timeline: [
            { kind: "insights_agreed", at: "2027-01-02T10:06:00.000Z" },
            { kind: "confirmed", at: "2027-01-02T10:05:00.000Z" },
            { kind: "asked", at: "2027-01-02T10:00:00.000Z" },
          ],
        },
      }),
    ),
  );
}

function mockCounts(page: Page, byStatus: Partial<Record<string, number>>) {
  const full = {
    pending: 0,
    confirmed: 0,
    unsubscribed: 0,
    bounced: 0,
    complained: 0,
    ...byStatus,
  };
  const total = Object.values(full).reduce((a, b) => a + b, 0);
  return page.route("**/api/v1/subscribers/count", (route) =>
    route.fulfill(json({ total, byStatus: full })),
  );
}

test("a reader's profile opens from the list, shows their story and gives the focus back @desktop", async ({
  page,
}) => {
  const problems = watchProblems(page);
  await signInAsOwner(page);
  await mockCounts(page, { confirmed: 1 });
  await mockReaders(page);
  await page.goto("/admin/subscribers");

  const opener = page.getByRole("button", { name: "Open maya@example.test" });
  await opener.click();
  const drawer = page.getByRole("dialog", { name: "Reader" });
  await expect(drawer).toBeVisible();
  await expect(drawer.getByText("maya@example.test")).toBeVisible();
  await expect(drawer.getByText("Confirmed", { exact: true }).first()).toBeVisible();
  await expect(drawer.getByText("Came from")).toBeVisible();
  await expect(drawer.getByText("Sign-up form")).toBeVisible();
  await expect(
    drawer.getByText("Emails opened and posts read to the end are not counted yet"),
  ).toBeVisible();

  const timeline = drawer.getByRole("list").last().getByRole("listitem");
  await expect(timeline).toHaveText([
    /Agreed to reading insights/,
    /Confirmed the address/,
    /Asked to join/,
  ]);
  await expectAccessible(page, "the reader profile");

  await page.keyboard.press("Escape");
  await expect(drawer).toBeHidden();
  await expect(opener).toBeFocused();

  await opener.click();
  await drawer.getByRole("button", { name: "Close reader panel" }).click();
  await expect(drawer).toBeHidden();
  expect(problems).toEqual([]);
});

test("a reader that cannot be loaded shows an error with a way to try again @desktop", async ({
  page,
}) => {
  await signInAsOwner(page);
  await mockCounts(page, { confirmed: 1 });
  await page.route("**/api/v1/subscribers?*", (route) =>
    route.fulfill(json({ data: [READER], nextCursor: null })),
  );
  await page.route("**/api/v1/subscribers/sub_mock*", (route) =>
    route.fulfill({
      status: 404,
      contentType: "application/json",
      body: JSON.stringify({
        error: { code: "not_found", message: "No reader has this ID.", field: null },
      }),
    }),
  );
  await page.goto("/admin/subscribers");
  await page.getByRole("button", { name: "Open maya@example.test" }).click();
  const drawer = page.getByRole("dialog", { name: "Reader" });
  await expect(drawer.getByRole("alert")).toContainText("No reader has this ID.");
  await expect(drawer.getByRole("button", { name: "Try again" })).toBeVisible();
});

test("List health says the list is in good shape, with a word and an icon on each card", async ({
  page,
}) => {
  const problems = watchProblems(page);
  await signInAsOwner(page);
  await mockCounts(page, { confirmed: 995, bounced: 5, pending: 7 });
  await page.goto("/admin/subscribers/health");

  await expect(page.getByRole("heading", { name: "List health", level: 1 })).toBeVisible();
  await expect(page.getByRole("status")).toContainText("Your list is in good shape");
  const cards = page.getByRole("listitem").filter({ hasText: "Bounce rate" });
  await expect(cards).toContainText("0.5%");
  await expect(cards).toContainText("Stay under 2%");
  await expect(cards).toContainText("Fine");
  await expect(page.getByRole("listitem").filter({ hasText: "Never confirmed" })).toContainText(
    "7",
  );
  await expect(page.getByText("Not counted yet")).toBeVisible();
  await expect(page.getByText("5 addresses stopped working.")).toBeVisible();
  await expectAccessible(page, "list health");
  expect(problems).toEqual([]);
});

test("List health asks for attention when a rate is over its limit", async ({ page }) => {
  await signInAsOwner(page);
  await mockCounts(page, { confirmed: 90, bounced: 10 });
  await page.goto("/admin/subscribers/health");
  await expect(page.getByRole("status")).toContainText("Your list needs attention");
  await expect(page.getByRole("listitem").filter({ hasText: "Bounce rate" })).toContainText(
    "Over the limit",
  );
  await expectAccessible(page, "list health, needs attention");
});

test("List health for a list with nobody confirmed says there is not enough to judge", async ({
  page,
}) => {
  await signInAsOwner(page);
  await mockCounts(page, { pending: 3 });
  await page.goto("/admin/subscribers/health");
  await expect(page.getByRole("status")).toContainText("Not enough readers to judge yet");
  await expect(page.getByText("Nothing so far.")).toBeVisible();
});

test("the Subscribers page links to List health and back @desktop", async ({ page }) => {
  await signInAsOwner(page);
  await page.goto("/admin/subscribers");
  await page.getByRole("link", { name: "List health" }).click();
  await expect(page).toHaveURL(/\/admin\/subscribers\/health$/);
  await expect(page.getByRole("heading", { name: "List health", level: 1 })).toBeVisible();
  await page.getByRole("link", { name: "Back to subscribers" }).click();
  await expect(page).toHaveURL(/\/admin\/subscribers$/);
});
