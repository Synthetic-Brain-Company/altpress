import { expect, test } from "@playwright/test";
import { signInAsOwner } from "./helpers";

// The shared parts (packages/ui) are built by Tailwind from class names the dashboard never
// writes itself. If the styles do not scan the parts, or a token class name is wrong, the screen
// loses its spacing without any error. Help is the one screen built on them so far.

test("the Help screen is built on Page and PageHeader, with the sizes of the tokens", async ({
  page,
}) => {
  await signInAsOwner(page);
  await page.goto("/admin/help");
  const title = page.getByRole("heading", { level: 1, name: "Help" });
  await expect(title).toBeVisible();

  const look = await page.evaluate(() => {
    const h1 = document.querySelector("main h1") as HTMLElement;
    const box = h1.closest("main > div") as HTMLElement;
    const root = getComputedStyle(document.documentElement);
    return {
      fontSize: getComputedStyle(h1).fontSize,
      fontWeight: getComputedStyle(h1).fontWeight,
      lineHeight: getComputedStyle(h1).lineHeight,
      padLeft: getComputedStyle(box).paddingLeft,
      padTop: getComputedStyle(box).paddingTop,
      maxWidth: getComputedStyle(box).maxWidth,
      tokenPadX: root.getPropertyValue("--page-pad-x").trim(),
      tokenPadY: root.getPropertyValue("--page-pad-y").trim(),
    };
  });

  expect(look.fontSize).toBe("24px");
  expect(look.lineHeight).toBe("32px");
  expect(look.fontWeight).toBe("600");
  expect(look.maxWidth).toBe("720px");
  const phone = page.viewportSize()?.width === 390;
  if (phone) {
    // The old rule at the end of styles.css still gives every page 1rem (14 px) on a phone. It
    // goes in PR 6 of the look fixes, and then this is the token's 16 px.
    expect(look.padLeft).toBe("14px");
  } else {
    expect(look.padLeft).toBe(look.tokenPadX);
    expect(look.padLeft).toBe("32px");
  }
  expect(look.padTop).toBe(look.tokenPadY);
  await expect(page.getByText("This screen is not built yet")).toBeVisible();
});
