import { bindings, defineConfig, exports, triggers } from "cf/config";

// Only the browser tests set ALTPRESS_E2E (tests/e2e/start-server.mjs): ENV=test sends email to the
// fake outbox, and the site address is the local dev server. A real site's config is written by the
// setup command and has neither.
const e2e = process.env.ALTPRESS_E2E === "1";

// The setup command writes the real name, domain and IDs for each site.
// These values work for local development and for the build.
export default defineConfig({
  worker: {
    name: "altpress",
    compatibilityDate: "2026-12-01",
    entrypoint: "src/worker.ts",
    observability: { enabled: true },
    exports: {
      ResendGate: exports.durableObject({ storage: "sqlite" }),
      SendLock: exports.durableObject({ storage: "sqlite" }),
      PublishWorkflow: exports.workflow({ name: "altpress-publish" }),
      SendIssue: exports.workflow({ name: "altpress-send" }),
      // One run at a time: a second press of the button waits for the first.
      SendInvites: exports.workflow({ name: "altpress-invites", concurrency: { limit: 1 } }),
    },
    // Every 5 minutes: a safety net for scheduled posts (the Workflow does the exact timing).
    triggers: [triggers.scheduled({ schedule: "*/5 * * * *" })],
    env: {
      ENV: bindings.text(e2e ? "test" : "production"),
      SITE_URL: bindings.text(e2e ? "http://localhost:4321" : "http://localhost:8787"),
      DB: bindings.d1({ id: "6f1d6a0e-4c0b-4b8e-9d3a-2f6f0a1b7c11", name: "altpress" }),
      KV: bindings.kv(),
      OAUTH_KV: bindings.kv(),
      BUCKET: bindings.r2(),
      IMAGES: bindings.images(),
      AI: bindings.ai(),
      SEARCH_LIMITER: bindings.rateLimit({ namespace: "1001", simple: { limit: 20, period: 60 } }),
      SUBSCRIBE_LIMITER: bindings.rateLimit({
        namespace: "1002",
        simple: { limit: 5, period: 60 },
      }),
      // Sign-in emails for one IP address and email address together (D-147). The browser tests
      // sign in many times a minute, so they get a high limit.
      SIGNIN_LIMITER: bindings.rateLimit({
        namespace: "1003",
        simple: { limit: e2e ? 1000 : 3, period: 60 },
      }),
      MASTER_KEY: bindings.secret(),
      FINGERPRINT_KEY: bindings.secret(),
      BETTER_AUTH_SECRET: bindings.secret(),
    },
  },
});
