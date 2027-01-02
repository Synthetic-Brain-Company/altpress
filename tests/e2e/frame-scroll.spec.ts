import { expect, type Page, test } from "@playwright/test";
import { signInAsOwner, unique } from "./helpers";

// The frame of the admin panel: the sidebar and the top bar stay where they are, and only the
// page area scrolls. Before this, hidden screen-reader words in table rows stuck out of the page
// area and made the whole browser window scroll, so the sidebar ended part of the way down.

const scrollInfo = (page: Page) =>
  page.evaluate(() => {
    const main = document.querySelector("main[data-app-main]");
    const menu = document.querySelector("nav[aria-label='Main']")?.closest("aside");
    return {
      windowScrolls:
        (document.scrollingElement?.scrollHeight ?? 0) > window.innerHeight ||
        (document.scrollingElement?.scrollTop ?? 0) > 0,
      innerHeight: window.innerHeight,
      mainScrolls: main ? main.scrollHeight > main.clientHeight : false,
      menuBottom: menu ? Math.round(menu.getBoundingClientRect().bottom) : null,
    };
  });

test("a long list scrolls the page area and never the whole window", async ({ page }) => {
  test.setTimeout(120_000);
  await signInAsOwner(page);
  // Enough rows to be taller than any screen in the tests.
  const word = unique("frame");
  for (let count = 0; count < 30; count++) {
    const made = await page.request.post("/api/v1/posts", { data: { title: `${word} ${count}` } });
    expect(made.status()).toBeLessThan(300);
  }
  // A short window, so the list is taller than the page area whatever the page size is.
  const size = page.viewportSize();
  if (size) await page.setViewportSize({ width: size.width, height: 420 });
  await page.goto("/admin/posts");
  await expect(page.getByRole("link", { name: new RegExp(word) }).first()).toBeVisible();

  const before = await scrollInfo(page);
  expect(before.mainScrolls, "the page area has more to scroll").toBe(true);
  expect(before.windowScrolls, "the window itself does not scroll").toBe(false);

  await page.locator("main[data-app-main]").evaluate((main) => {
    main.scrollTop = main.scrollHeight;
  });
  const after = await scrollInfo(page);
  expect(after.windowScrolls, "still no window scroll at the end of the list").toBe(false);
  // On a phone there is no side menu, so it has nothing to check there.
  const width = page.viewportSize()?.width ?? 0;
  if (after.menuBottom !== null && width >= 1024) {
    expect(after.menuBottom, "the side menu still reaches the bottom of the window").toBe(
      after.innerHeight,
    );
  }
});

test("Agents, Research and Newsletter writing have the same side space as the other pages @desktop", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signInAsOwner(page);
  // How far the page title is from the left edge of the page area.
  const indent = async (path: string) => {
    await page.goto(path);
    const title = page.getByRole("heading", { level: 1 });
    await expect(title).toBeVisible();
    return page.evaluate(() => {
      const main = document.querySelector("main[data-app-main]");
      const h1 = main?.querySelector("h1");
      return main && h1
        ? Math.round(h1.getBoundingClientRect().left - main.getBoundingClientRect().left)
        : -1;
    });
  };
  const usual = await indent("/admin/posts");
  expect(usual, "the other pages have side space").toBeGreaterThan(0);
  for (const path of ["/admin/agents", "/admin/agents/research", "/admin/agents/newsletter"]) {
    expect(await indent(path), `${path}: side space`).toBe(usual);
  }
});

test("the editor panel fills the page area without using the window height @desktop", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signInAsOwner(page);
  await page.getByRole("button", { name: "New post" }).first().click();
  await expect(page).toHaveURL(/\/admin\/posts\/pst_/);
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  const panel = page.getByRole("complementary", { name: "Post panel" });
  await expect(panel).toBeVisible();
  const box = await panel.evaluate((node) => {
    const main = document.querySelector("main[data-app-main]");
    return {
      panel: Math.round(node.getBoundingClientRect().height),
      main: main ? Math.round(main.clientHeight) : 0,
    };
  });
  expect(box.panel).toBe(box.main);
  // Making the window shorter makes the panel shorter with it, and the window still does not scroll.
  await page.setViewportSize({ width: 1440, height: 600 });
  const small = await panel.evaluate((node) => {
    const main = document.querySelector("main[data-app-main]");
    return {
      panel: Math.round(node.getBoundingClientRect().height),
      main: main ? Math.round(main.clientHeight) : 0,
      windowScrolls: (document.scrollingElement?.scrollHeight ?? 0) > window.innerHeight,
    };
  });
  expect(small.panel).toBe(small.main);
  expect(small.windowScrolls).toBe(false);
});
