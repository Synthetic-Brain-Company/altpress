import { bindings, defineConfig } from "cf/config";

// The setup command writes the real name, domain and IDs for each site.
// These values work for local development and for the build.
export default defineConfig({
  worker: {
    name: "altpress",
    compatibilityDate: "2026-12-01",
    entrypoint: "src/worker.ts",
    observability: { enabled: true },
    env: {
      ENV: bindings.text("production"),
      SITE_URL: bindings.text("http://localhost:8787"),
      DB: bindings.d1({ name: "altpress" }),
      KV: bindings.kv(),
      BUCKET: bindings.r2(),
      MASTER_KEY: bindings.secret(),
      FINGERPRINT_KEY: bindings.secret(),
      BETTER_AUTH_SECRET: bindings.secret(),
    },
  },
});
