// Bindings that the test config in vitest.workers.config.ts gives to every test.
declare namespace Cloudflare {
  interface Env {
    ENV: string;
    DB: D1Database;
    KV: KVNamespace;
    BUCKET: R2Bucket;
  }
}
