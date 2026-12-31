import { expect, test } from "@playwright/test";
import { expectAccessible, signInAsOwner, watchProblems } from "./helpers";

// Every dashboard screen that is built opens without a script error and passes axe-core.

const SCREENS: [string, string][] = [
  ["/admin/posts", "Posts"],
  ["/admin/media", "Media"],
  ["/admin/newsletter", "Newsletter"],
  ["/admin/subscribers", "Subscribers"],
  ["/admin/agents", "Agents"],
  ["/admin/agents/research", "Research"],
  ["/admin/agents/newsletter", "Newsletter writing"],
  ["/admin/agents/activity", "Activity"],
  ["/admin/approvals", "Approvals"],
  ["/admin/data", "Import and export"],
  ["/admin/settings", "Settings"],
  ["/admin/settings/design", "Site design"],
  ["/admin/settings/code", "Site code"],
  ["/admin/settings/email", "Email sending"],
  ["/admin/settings/team", "Team"],
  ["/admin/settings/labels", "Tags and categories"],
  ["/admin/settings/keys", "Agent keys and API"],
];

test("every built dashboard screen opens and passes the accessibility check", async ({ page }) => {
  test.setTimeout(240_000);
  const problems = watchProblems(page);
  await signInAsOwner(page);
  const bad: string[] = [];
  for (const [path, name] of SCREENS) {
    await page.goto(path);
    await expect(page.getByRole("main")).toBeVisible();
    await page.waitForLoadState("networkidle");
    try {
      await expectAccessible(page, name);
    } catch (error) {
      bad.push(
        String((error as Error).message)
          .split("\n")
          .slice(0, 12)
          .join("\n"),
      );
    }
  }
  expect(bad, "screens with accessibility problems").toEqual([]);
  expect(problems).toEqual([]);
});
