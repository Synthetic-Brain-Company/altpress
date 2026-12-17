import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["packages/*/src/**/*.test.ts", "scripts/**/*.test.mjs"],
    // `pnpm test:coverage`. docs/TESTING.md asks for 90% lines in crypto and email.
    // core and auth are tested inside workerd, where this tool cannot measure them yet.
    coverage: {
      provider: "v8",
      include: ["packages/crypto/src/**", "packages/email/src/**"],
      exclude: ["**/*.test.ts"],
      thresholds: {
        "packages/crypto/src/**": { lines: 90 },
        "packages/email/src/**": { lines: 90 },
      },
    },
  },
});
