import { expect, test } from "@playwright/test";
import { expectAccessible, signInAsOwner, unique, watchProblems } from "./helpers";

// The pages that count visits (D-171). The search, not found and email choices pages do not.
const COUNTED_PAGES = ["the home page", "a post", "a category", "a tag"];

// The reader pages in the Margin theme (D-149): light and dark, wide and narrow (the four projects
// in playwright.config.ts), with no serious accessibility problem, no script, no cookie, and
// nothing loaded from another address.

const p = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });
const heading = (text: string) => ({
  type: "heading",
  attrs: { level: 2 },
  content: [{ type: "text", text }],
});

test("the reader pages pass axe-core, send no script and no cookie, and load nothing from outside", async ({
  page,
  baseURL,
}) => {
  test.setTimeout(180_000);
  const word = unique("margin").replaceAll(" ", "-");
  await signInAsOwner(page);
  const category = await (
    await page.request.post("/api/v1/categories", { data: { name: `Cities ${word}` } })
  ).json();
  const created = await page.request.post("/api/v1/posts", {
    data: {
      title: `A quiet post ${word}`,
      subtitle: "A line under the title.",
      categoryId: category.id,
      tags: [`rent ${word}`],
      content: {
        type: "doc",
        content: [
          p("Every eleven months the same message comes. It is polite, and it costs money."),
          heading("The habit"),
          {
            type: "blockquote",
            content: [p("A raise on rent compounds. A raise on salary often does not.")],
          },
          {
            type: "bulletList",
            content: ["One thing.", "Another thing."].map((text) => ({
              type: "listItem",
              content: [p(text)],
            })),
          },
          p("The end."),
        ],
      },
    },
  });
  const post = await created.json();
  expect((await page.request.post(`/api/v1/posts/${post.id}/publish`, { data: {} })).status()).toBe(
    200,
  );
  await page.context().clearCookies();

  const problems = watchProblems(page);
  const outside: string[] = [];
  const origin = new URL(baseURL ?? "http://localhost:4321").origin;
  page.on("request", (request) => {
    if (!request.url().startsWith("data:") && !request.url().startsWith(origin)) {
      outside.push(request.url());
    }
  });

  const pages: [string, string][] = [
    ["/", "the home page"],
    [`/${post.slug}`, "a post"],
    [`/category/${category.slug}`, "a category"],
    [`/tag/rent-${word}`, "a tag"],
    [`/search?q=${encodeURIComponent("polite")}`, "the search results"],
    ["/search", "the search page"],
    ["/no-such-page-anywhere", "the page not found page"],
    ["/preferences", "the email choices page"],
  ];
  for (const [path, label] of pages) {
    const res = await page.goto(path);
    await page.waitForLoadState("networkidle");
    expect(res?.status(), label).toBe(path.startsWith("/no-such") ? 404 : 200);
    await expect(page.getByRole("main"), label).toBeVisible();
    await expect(page.getByRole("heading", { level: 1 }), label).toHaveCount(1);
    await expectAccessible(page, label);
    // The dev server adds its own reload script, which is not ours. The fonts came from the site itself.
    // The only script is the site stats script (D-171): written into the page, with no address.
    expect(
      await page.evaluate(() =>
        [...document.scripts]
          .filter((script) => !script.src.includes("/@vite/"))
          .map((script) => (script.src === "" ? "inline" : script.src)),
      ),
      `${label}: scripts`,
    ).toEqual(COUNTED_PAGES.includes(label) ? ["inline"] : []);
    const faces = await page.evaluate(() =>
      [...document.fonts].map((face) => face.family.replaceAll('"', "")),
    );
    expect(faces, `${label}: Margin fonts`).toContain("Source Serif 4");
    expect(faces, `${label}: no Concrete font`).not.toContain("Archivo Black");
  }
  expect(await page.context().cookies(), "the reader site sets no cookie").toEqual([]);
  expect(outside, "nothing is loaded from another address").toEqual([]);
  expect(problems).toEqual([]);
});

test("the menu folds into a Menu button on a narrow screen and shows as links on a wide one", async ({
  page,
}) => {
  await page.goto("/");
  const search = page.locator("header.site").getByRole("link", { name: "Search" });
  const width = page.viewportSize()?.width ?? 1280;
  if (width < 720) {
    const menu = page.getByText("Menu", { exact: true });
    await expect(menu).toBeVisible();
    await expect(search).toBeHidden();
    await menu.click();
    await expect(search).toBeVisible();
  } else {
    await expect(page.getByText("Menu", { exact: true })).toBeHidden();
    await expect(search).toBeVisible();
  }
});

test("a keyboard user sees a focus outline and can skip to the text", async ({ page }) => {
  await page.goto("/");
  await page.keyboard.press("Tab");
  const skip = page.getByRole("link", { name: "Skip to the text" });
  await expect(skip).toBeFocused();
  await expect(skip).toBeInViewport();
  const outline = await skip.evaluate((el) => getComputedStyle(el).outlineWidth);
  expect(Number.parseFloat(outline)).toBeGreaterThanOrEqual(3);
});

test("the page follows the device: dark when the device is dark, light when it is light", async ({
  page,
}) => {
  await page.goto("/");
  const colour = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  const dark = await page.evaluate(() => matchMedia("(prefers-color-scheme: dark)").matches);
  expect(colour).toBe(dark ? "rgb(18, 18, 20)" : "rgb(255, 255, 255)");
});
