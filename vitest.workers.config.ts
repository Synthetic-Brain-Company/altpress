import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

// Runs tests inside workerd with local D1, KV and R2. Pass a folder to pick which tests run.
export default defineConfig({
  plugins: [
    cloudflareTest({
      miniflare: {
        compatibilityDate: "2026-12-01",
        compatibilityFlags: ["nodejs_compat"],
        d1Databases: ["DB"],
        kvNamespaces: ["KV"],
        r2Buckets: ["BUCKET"],
        bindings: { ENV: "test" },
      },
    }),
  ],
  test: {
    include: ["apps/worker/test/**/*.test.ts", "tests/**/*.test.ts"],
  },
});
