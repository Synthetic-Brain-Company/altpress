import { expect, test } from "@playwright/test";
import { signInAsOwner, watchProblems } from "./helpers";

// A one pixel picture. It is enough to give a post a cover.
const PICTURE = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==",
  "base64",
);

test("the cover picture buttons in the post settings stay on one line and inside the panel", async ({
  page,
}) => {
  // A narrow window, like a small phone or a bigger text size: three buttons do not fit in one row.
  await page.setViewportSize({ width: 320, height: 800 });
  const problems = watchProblems(page);
  await signInAsOwner(page);
  await page.getByRole("button", { name: "New post" }).first().click();
  await expect(page).toHaveURL(/\/admin\/posts\/pst_/);
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  const panel = page.getByRole("dialog", { name: "Post settings" });
  await expect(panel).toBeVisible();

  await page
    .locator('input[type="file"][aria-label="Choose a cover picture"]')
    .setInputFiles({ name: "cover.png", mimeType: "image/png", buffer: PICTURE });
  await expect(panel.getByRole("button", { name: "Change picture" })).toBeVisible();

  const box = await panel.boundingBox();
  expect(box).not.toBeNull();
  for (const name of ["Change picture", "Your pictures", "Remove"]) {
    const button = panel.getByRole("button", { name, exact: true });
    const at = await button.boundingBox();
    expect(at, name).not.toBeNull();
    expect(at ? at.x + at.width : 0, `${name} is inside the panel`).toBeLessThanOrEqual(
      (box?.x ?? 0) + (box?.width ?? 0),
    );
    // A button is 32 px high. Words that break into two lines spill out of it, so its content
    // becomes taller or wider than the button itself.
    const spill = await button.evaluate((node) => ({
      tall: node.scrollHeight - node.clientHeight,
      wide: node.scrollWidth - node.clientWidth,
    }));
    expect(spill.tall, `${name}: words spill out of the button (height)`).toBeLessThanOrEqual(0);
    expect(spill.wide, `${name}: words spill out of the button (width)`).toBeLessThanOrEqual(0);
  }
  expect(problems).toEqual([]);
});

test("the address of a new post follows its title and sits at the top of the settings", async ({
  page,
}) => {
  const problems = watchProblems(page);
  await signInAsOwner(page);
  await page.getByRole("button", { name: "New post" }).first().click();
  await expect(page).toHaveURL(/\/admin\/posts\/pst_/);
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  const address = page.getByRole("textbox", { name: "Address" });
  await expect(address).toHaveValue(/^untitled-post/);
  // The "Saved" label can already be on the screen, so wait for the save itself.
  const nextSave = () =>
    page.waitForResponse(
      (response) =>
        response.request().method() === "PATCH" && /\/api\/v1\/posts\/pst_/.test(response.url()),
    );

  // The writer types a title with the panel closed. The next time it opens, the address has changed.
  await page.getByRole("button", { name: "Close post settings" }).click();
  const title = `A new beginning ${Date.now().toString(36)}`;
  const titleSaved = nextSave();
  await page.getByRole("textbox", { name: "Title", exact: true }).fill(title);
  await titleSaved;
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await expect(address).toHaveValue(title.toLowerCase().replaceAll(" ", "-"));

  // It is the first field of the panel: above the tags and the cover picture.
  const top = (await address.boundingBox())?.y ?? 0;
  const tags = (await page.getByPlaceholder("Add a tag").boundingBox())?.y ?? 0;
  expect(top).toBeGreaterThan(0);
  expect(top).toBeLessThan(tags);

  // An address typed by hand stays when the title changes again.
  // The four browser projects share one database, so each run needs an address of its own.
  const chosen = `my-own-address-${Date.now().toString(36)}`;
  const addressSaved = nextSave();
  await address.fill(chosen);
  await address.blur();
  expect((await addressSaved).status()).toBe(200);
  await page.getByRole("button", { name: "Close post settings" }).click();
  const secondTitleSaved = nextSave();
  await page.getByRole("textbox", { name: "Title", exact: true }).fill(`${title} again`);
  await secondTitleSaved;
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await expect(address).toHaveValue(chosen);
  expect(problems).toEqual([]);
});
