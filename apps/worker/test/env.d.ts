// Bindings that the test config in vitest.workers.config.ts gives to every test.
declare namespace Cloudflare {
  interface Env {
    ENV: string;
    DB: D1Database;
    KV: KVNamespace;
    BUCKET: R2Bucket;
  }
}

// Vitest runs on Vite, which adds import.meta.glob. Only the form used in db.test.ts is typed here.
interface ImportMeta {
  glob(
    pattern: string,
    options: { query: "?raw"; import: "default"; eager: true },
  ): Record<string, string>;
}
