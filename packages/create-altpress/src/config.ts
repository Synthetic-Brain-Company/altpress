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
      PublishWorkflow: exports.workflow({ name: ${quote("site name", `${site.name}-publish`)} }),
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
      MASTER_KEY: bindings.secret(),
      FINGERPRINT_KEY: bindings.secret(),
      BETTER_AUTH_SECRET: bindings.secret(),
    },
  },
});
`;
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
