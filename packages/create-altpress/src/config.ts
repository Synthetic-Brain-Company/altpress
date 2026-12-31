export interface SiteConfig {
  /** The Worker name, also used for the database, bucket and KV names. */
  name: string;
  siteUrl: string;
  databaseId: string;
  kvId: string;
  bucket: string;
}

/** Only these characters can go inside a quoted value. Anything else could change the file. */
const SAFE_VALUE = /^[A-Za-z0-9:/._-]+$/;

function quote(label: string, value: string): string {
  if (!SAFE_VALUE.test(value)) {
    throw new Error(`The ${label} has a character that cannot go in the config file.`);
  }
  return JSON.stringify(value);
}

/** The text of `apps/worker/cloudflare.config.ts` for one site. Secrets are not in it. */
export function renderConfig(site: SiteConfig): string {
  return `import { bindings, defineConfig, exports, triggers } from "cf/config";

// Written by the AltPress setup command for this site.
export default defineConfig({
  worker: {
    name: ${quote("site name", site.name)},
    compatibilityDate: "2026-12-01",
    entrypoint: "src/worker.ts",
    observability: { enabled: true },
    exports: {
      ResendGate: exports.durableObject({ storage: "sqlite" }),
      SendLock: exports.durableObject({ storage: "sqlite" }),
      PublishWorkflow: exports.workflow({ name: ${quote("site name", `${site.name}-publish`)} }),
      SendIssue: exports.workflow({ name: ${quote("site name", `${site.name}-send`)} }),
      SendInvites: exports.workflow({
        name: ${quote("site name", `${site.name}-invites`)},
        concurrency: { limit: 1 },
      }),
    },
    triggers: [triggers.scheduled({ schedule: "*/5 * * * *" })],
    env: {
      ENV: bindings.text("production"),
      SITE_URL: bindings.text(${quote("site address", site.siteUrl)}),
      DB: bindings.d1({ id: ${quote("database ID", site.databaseId)}, name: ${quote("site name", site.name)} }),
      KV: bindings.kv({ id: ${quote("KV ID", site.kvId)} }),
      OAUTH_KV: bindings.kv({ id: ${quote("KV ID", site.kvId)} }),
      BUCKET: bindings.r2({ name: ${quote("bucket name", site.bucket)} }),
      IMAGES: bindings.images(),
      AI: bindings.ai(),
      SEARCH_LIMITER: bindings.rateLimit({ namespace: ${quote("rate limit number", rateLimitNamespace(site.name))}, simple: { limit: 20, period: 60 } }),
      SUBSCRIBE_LIMITER: bindings.rateLimit({ namespace: ${quote("rate limit number", rateLimitNamespace(`${site.name}-subscribe`))}, simple: { limit: 5, period: 60 } }),
      SIGNIN_LIMITER: bindings.rateLimit({ namespace: ${quote("rate limit number", rateLimitNamespace(`${site.name}-signin`))}, simple: { limit: 3, period: 60 } }),
      MASTER_KEY: bindings.secret(),
      FINGERPRINT_KEY: bindings.secret(),
      BETTER_AUTH_SECRET: bindings.secret(),
    },
  },
});
`;
}

/**
 * The number that names this site's rate limit counters. It must be unique in the Cloudflare
 * account, so it comes from the site name (the same name gives the same number, and two sites on
 * one account do not share counters).
 */
export function rateLimitNamespace(siteName: string): string {
  let hash = 2166136261;
  for (const char of siteName) {
    hash = Math.imul(hash ^ char.charCodeAt(0), 16777619) >>> 0;
  }
  return String(1000 + (hash % 2_000_000_000));
}

/** A name for Cloudflare resources from the site name: lowercase letters, digits and hyphens. */
export function slugify(siteName: string): string {
  const slug = siteName
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/g, "");
  return slug ? `altpress-${slug}` : "altpress-site";
}
