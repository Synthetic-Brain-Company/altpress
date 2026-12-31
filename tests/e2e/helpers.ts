import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";

export const OWNER_EMAIL = "owner@example.com";

/** A name no other run has used, so journeys that share one database do not meet each other. */
export const unique = (word: string) =>
  `${word} ${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`;

interface Mail {
  to: string;
  subject: string;
  text: string;
}

/** The emails the test site "sent" (D-144). */
export async function outbox(page: Page): Promise<Mail[]> {
  const res = await page.request.get("/api/test/outbox");
  expect(res.status()).toBe(200);
  return ((await res.json()) as { messages: Mail[] }).messages;
}

/** The newest email to this address that holds a link whose address contains `part`. */
export async function linkFromMail(page: Page, to: string, part: string): Promise<string> {
  let found = "";
  await expect
    .poll(async () => {
      const mails = (await outbox(page)).filter((mail) => mail.to === to);
      for (const mail of mails.reverse()) {
        const link = mail.text.match(new RegExp(`https?://\\S*${part}\\S*`))?.[0];
        if (link) {
          found = link;
          return true;
        }
      }
      return false;
    })
    .toBe(true);
  return found;
}

/** Signs in the owner with a magic link, the way a person does. Finishes the setup steps if shown. */
export async function signInAsOwner(page: Page) {
  await page.goto("/admin/sign-in");
  await page.getByLabel("Email").fill(OWNER_EMAIL);
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect(page.getByText("Check your email")).toBeVisible();
  const link = await linkFromMail(page, OWNER_EMAIL, "magic-link/verify");
  await page.goto(link);
  // A fresh site shows the setup steps first. Wait for whichever screen comes.
  const home = page.getByRole("heading", { name: /Good (morning|afternoon|evening)/ });
  const finish = page.getByRole("button", { name: "Finish setup" });
  const skip = page.getByRole("button", { name: "Skip for now" });
  await expect(home.or(skip.first()).or(finish)).toBeVisible();
  for (let step = 0; step < 6 && !(await home.isVisible()); step++) {
    if (await finish.isVisible()) await finish.click();
    else if (await skip.first().isVisible()) await skip.first().click();
    await page.waitForTimeout(300);
  }
  await expect(
    page.getByRole("heading", { name: /Good (morning|afternoon|evening)/ }),
  ).toBeVisible();
}

/**
 * Checks a screen with axe-core, at WCAG 2.1 AA.
 */
export async function expectAccessible(page: Page, label: string) {
  const result = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  const lines = result.violations.map(
    (violation) =>
      `${violation.id} (${violation.impact}): ${violation.help}. ${violation.nodes.length} place(s), first: ${violation.nodes[0]?.target.join(" ")}`,
  );
  expect(lines, `${label} has accessibility problems`).toEqual([]);
}

/** Collects the browser's own complaints about a page: script errors and blocked scripts. */
export function watchProblems(page: Page): string[] {
  const problems: string[] = [];
  page.on("pageerror", (error) => problems.push(`error: ${error.message}`));
  page.on("console", (message) => {
    const text = message.text();
    // The dev server's own hot-reload script is blocked by the strict policy and is not ours.
    if (text.includes("@vite/client")) return;
    if (message.type() === "error" && /Content Security Policy|Refused to/i.test(text)) {
      problems.push(`blocked: ${text.slice(0, 160)}`);
    }
  });
  return problems;
}
