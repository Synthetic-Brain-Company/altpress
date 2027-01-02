import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, type Page, test } from "@playwright/test";
import { signInAsOwner } from "./helpers";

// The admin panel's colours (docs/design-tokens.json, packages/dashboard/src/tokens.css). Every
// colour of the file must show up as written, in light and in dark, and "system" must follow the
// device. The file is the source of truth, so a colour edited in one place and not the other fails.

type Colours = Record<string, string>;
const tokens = JSON.parse(readFileSync(join(process.cwd(), "docs/design-tokens.json"), "utf8")) as {
  color: { light: Colours; dark: Colours };
};

/** "#FCFBF9" as the browser writes it: "rgb(252, 251, 249)". Colours with a fade are skipped. */
function rgb(hex: string): string | null {
  const match = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!match?.[1]) return null;
  const value = Number.parseInt(match[1], 16);
  return `rgb(${(value >> 16) & 255}, ${(value >> 8) & 255}, ${value & 255})`;
}

/** What each colour name of the file is, as the page shows it now. */
async function shown(page: Page, names: string[]): Promise<Colours> {
  return page.evaluate((list) => {
    const probe = document.createElement("div");
    document.body.append(probe);
    const out: Record<string, string> = {};
    for (const name of list) {
      probe.style.backgroundColor = "";
      probe.style.backgroundColor = `var(--${name})`;
      out[name] = getComputedStyle(probe).backgroundColor;
    }
    probe.remove();
    return out;
  }, names);
}

const setTheme = (page: Page, theme: string) =>
  page.evaluate((value) => {
    document.documentElement.dataset.theme = value;
  }, theme);

test("every colour of the token file shows as written, in light and dark @desktop", async ({
  page,
}) => {
  await signInAsOwner(page);
  await page.goto("/admin/");
  const names = Object.keys(tokens.color.light);
  expect(Object.keys(tokens.color.dark).sort()).toEqual([...names].sort());
  for (const theme of ["light", "dark"] as const) {
    await setTheme(page, theme);
    const now = await shown(page, names);
    for (const name of names) {
      const want = rgb(tokens.color[theme][name] ?? "");
      if (want === null) continue;
      expect(now[name], `${theme}: ${name}`).toBe(want);
    }
  }
});

test("the system theme follows the device @desktop", async ({ page }) => {
  await signInAsOwner(page);
  await page.goto("/admin/");
  await setTheme(page, "system");
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    const now = await shown(page, ["bg-app", "text", "warning-tint", "danger-solid"]);
    for (const name of Object.keys(now)) {
      expect(now[name], `${scheme}: ${name}`).toBe(rgb(tokens.color[scheme][name] ?? "") as string);
    }
  }
});

test("the sizes, layers and shadows of the token file are on the page @desktop", async ({
  page,
}) => {
  await signInAsOwner(page);
  await page.goto("/admin/");
  const now = await page.evaluate(() => {
    const style = getComputedStyle(document.documentElement);
    const names = [
      "--sidebar-width",
      "--topbar-height",
      "--page-pad-x",
      "--drawer-width",
      "--z-drawer",
      "--z-tooltip",
      "--shadow-3",
    ];
    return Object.fromEntries(names.map((name) => [name, style.getPropertyValue(name).trim()]));
  });
  expect(now).toMatchObject({
    "--sidebar-width": "240px",
    "--topbar-height": "52px",
    "--page-pad-x": "32px",
    "--drawer-width": "384px",
    "--z-drawer": "40",
    "--z-tooltip": "70",
  });
  expect(now["--shadow-3"], "the drawer shadow is defined").not.toBe("");
});
