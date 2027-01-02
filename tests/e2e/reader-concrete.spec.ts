import { expect, type Page, test } from "@playwright/test";
import { expectAccessible, signInAsOwner, unique, watchProblems } from "./helpers";

// The pages that count visits (D-171). The search, not found and email choices pages do not.
const COUNTED_PAGES = ["the home page", "a post", "a category", "a tag"];

// The Concrete theme (D-150): the owner chooses it on Site design, readers see it, and every page
// passes axe-core in light and dark, wide and narrow, with no script and no cookie. The theme goes
// back to Margin at the end, so the other journeys see the default.

/**
 * A change of theme shows within about 5 seconds (a Worker remembers the content version that long,
 * D-150). This waits until the home page is drawn in the theme that has this font.
 */
async function waitForFont(page: Page, font: string) {
  await expect
    .poll(async () => (await page.request.get("/")).text(), { timeout: 30_000, intervals: [500] })
    .toContain(`font-family:"${font}"`);
}

const p = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });
const heading = (text: string) => ({
  type: "heading",
  attrs: { level: 2 },
  content: [{ type: "text", text }],
});

test("the owner chooses Concrete on the Site design screen @desktop", async ({ page }) => {
  await signInAsOwner(page);
  try {
    await page.goto("/admin/settings/design");
    await expect(page.getByRole("heading", { name: "Site design", exact: true })).toBeVisible();
    await expect(page.getByRole("radio", { name: /Margin/ })).toBeChecked();
    await page.getByRole("radio", { name: /Concrete/ }).check({ force: true });
    await expect(page.getByText("Concrete is black and yellow")).toBeVisible();
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByRole("status")).toHaveText("Saved.");
    await page.reload();
    await expect(page.getByRole("radio", { name: /Concrete/ })).toBeChecked();
    await expectAccessible(page, "the Site design screen with Concrete chosen");
    const read = await (await page.request.get("/api/v1/settings")).json();
    expect(read.design.readerTheme).toBe("concrete");
  } finally {
    await page.request.patch("/api/v1/settings", { data: { design: { readerTheme: "margin" } } });
    await waitForFont(page, "Source Serif 4");
  }
});

test("readers see Concrete on every page, light and dark, wide and narrow", async ({ page }) => {
  test.setTimeout(240_000);
  const word = unique("concrete").replaceAll(" ", "-");
  await signInAsOwner(page);
  try {
    const chosen = await page.request.patch("/api/v1/settings", {
      data: { design: { readerTheme: "concrete" } },
    });
    expect(chosen.status(), await chosen.text()).toBe(200);
    await waitForFont(page, "Archivo Black");

    const category = await (
      await page.request.post("/api/v1/categories", { data: { name: `Cities ${word}` } })
    ).json();
    const created = await page.request.post("/api/v1/posts", {
      data: {
        title: `A heavy post ${word}`,
        subtitle: "A line under the title.",
        categoryId: category.id,
        tags: [`rent ${word}`],
        content: {
          type: "doc",
          content: [
            p("Every eleven months the same message comes. It is polite, and it costs money."),
            heading("The habit"),
            { type: "blockquote", content: [p("A raise on rent compounds.")] },
            {
              type: "bulletList",
              content: ["One thing.", "Another thing."].map((text) => ({
                type: "listItem",
                content: [p(text)],
              })),
            },
            heading("What to do"),
            p("The end."),
          ],
        },
      },
    });
    const post = await created.json();
    expect(
      (await page.request.post(`/api/v1/posts/${post.id}/publish`, { data: {} })).status(),
    ).toBe(200);
    await page.context().clearCookies();

    const problems = watchProblems(page);
    const outside: string[] = [];
    const origin = new URL(page.url()).origin;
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
        [...document.fonts].map((face) => `${face.family.replaceAll('"', "")}:${face.status}`),
      );
      expect(faces.join(), `${label}: the fonts Concrete asks for`).toContain("Archivo Black");
      expect(faces.join(), `${label}: no Margin font`).not.toContain("Source Serif");
    }
    // The post page has the side column with links to its headings, and they work.
    await page.goto(`/${post.slug}`);
    await expect(page.getByRole("heading", { name: "On this page" })).toBeVisible();
    await page.getByRole("link", { name: "What to do" }).first().click();
    await expect(page).toHaveURL(/#what-to-do$/);
    expect(await page.context().cookies(), "the reader site sets no cookie").toEqual([]);
    expect(outside, "nothing is loaded from another address").toEqual([]);
    expect(problems).toEqual([]);
  } finally {
    await signInAsOwner(page);
    await page.request.patch("/api/v1/settings", { data: { design: { readerTheme: "margin" } } });
    await waitForFont(page, "Source Serif 4");
  }
});
