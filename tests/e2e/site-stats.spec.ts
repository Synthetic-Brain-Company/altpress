import { expect, test } from "@playwright/test";
import { expectAccessible, signInAsOwner, unique, watchProblems } from "./helpers";

// Site stats with no cookies (D-171), start to end in a real browser: a reader opens a post, the
// site script counts the visit, and the owner sees the post on the Analytics screen.

const NORMAL_BROWSER =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

test("a visit to a post shows on the Analytics screen, and the reader gets no cookie @desktop", async ({
  page,
  browser,
}) => {
  test.setTimeout(120_000);
  const word = unique("stats");
  const title = `A post about counting ${word}`;
  await signInAsOwner(page);
  const created = await page.request.post("/api/v1/posts", {
    data: {
      title,
      content: {
        type: "doc",
        content: [{ type: "paragraph", content: [{ type: "text", text: "Counting readers." }] }],
      },
    },
  });
  const post = await created.json();
  expect((await page.request.post(`/api/v1/posts/${post.id}/publish`, { data: {} })).status()).toBe(
    200,
  );

  // A reader with a normal browser. The test browser calls itself a robot, and robots are not
  // counted, so this one says it is not.
  const reader = await browser.newContext({ userAgent: NORMAL_BROWSER });
  await reader.addInitScript(() => {
    Object.defineProperty(navigator, "webdriver", { get: () => false });
  });
  const readerPage = await reader.newPage();
  const counted = readerPage.waitForResponse(
    (response) => response.url().endsWith("/e/v") && response.request().method() === "POST",
  );
  await readerPage.goto(`/${post.slug}`);
  const answer = await counted;
  expect(answer.status()).toBe(204);
  expect(answer.headers()["set-cookie"]).toBeUndefined();
  expect(await reader.cookies()).toEqual([]);
  expect(
    await readerPage.evaluate(() => ({
      local: window.localStorage.length,
      session: window.sessionStorage.length,
    })),
  ).toEqual({ local: 0, session: 0 });
  await reader.close();

  // The owner sees it.
  const problems = watchProblems(page);
  await page.goto("/admin/analytics");
  await expect(page.getByRole("heading", { level: 1, name: "Analytics" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Top pages" })).toBeVisible();
  await expect(page.getByText(title)).toBeVisible();
  await expect(page.getByText("Page views", { exact: true })).toBeVisible();
  await expectAccessible(page, "the Analytics screen");

  // Another range asks again and still answers.
  await page.getByRole("button", { name: "7 days" }).click();
  await expect(page.getByRole("button", { name: "7 days" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.getByText(title)).toBeVisible();
  expect(problems).toEqual([]);
});
