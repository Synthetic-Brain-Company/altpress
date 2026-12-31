import { defineConfig } from "@playwright/test";

// The site runs for real on this computer (tests/e2e/start-server.mjs, D-144). Every journey runs
// in light and dark, at a phone width and at a desktop width. They share one local database, so
// they run one at a time and each one uses names of its own.
// The dashboard shell does not shrink to a phone yet: the side menu keeps its width and the page
// is cut off (DESIGN.md says it should become a drawer below 1024 px). Journeys that need to click
// in the dashboard are tagged @desktop and do not run at phone width. Sign-in, the reader site and
// the accessibility check of every screen do. See D-144.
const PHONE = { width: 390, height: 844 };
const DESKTOP = { width: 1280, height: 800 };
// Only for a computer whose browser is not in the place Playwright expects.
const launchOptions = process.env.PW_CHROMIUM_PATH
  ? { executablePath: process.env.PW_CHROMIUM_PATH }
  : {};

export default defineConfig({
  testDir: "tests/e2e",
  retries: 0,
  // One line per test, so a slow run can be followed in the CI log.
  reporter: [["list"]],
  globalTimeout: 20 * 60_000,
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  webServer: {
    command: "node tests/e2e/start-server.mjs",
    url: "http://localhost:4321/admin/sign-in",
    reuseExistingServer: !process.env.CI,
    timeout: 240_000,
  },
  use: { baseURL: "http://localhost:4321", trace: "off" },
  projects: [
    {
      name: "desktop-light",
      use: { browserName: "chromium", launchOptions, colorScheme: "light", viewport: DESKTOP },
    },
    {
      name: "desktop-dark",
      use: { browserName: "chromium", launchOptions, colorScheme: "dark", viewport: DESKTOP },
    },
    {
      name: "phone-light",
      use: { browserName: "chromium", launchOptions, colorScheme: "light", viewport: PHONE },
      grepInvert: /@desktop/,
    },
    {
      name: "phone-dark",
      use: { browserName: "chromium", launchOptions, colorScheme: "dark", viewport: PHONE },
      grepInvert: /@desktop/,
    },
  ],
});
