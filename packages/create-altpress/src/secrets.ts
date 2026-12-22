export interface SiteSecrets {
  MASTER_KEY: string;
  FINGERPRINT_KEY: string;
  BETTER_AUTH_SECRET: string;
}

const SECRET_BYTES = 32;

function newKey(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(SECRET_BYTES));
  return btoa(String.fromCharCode(...bytes));
}

/**
 * The three Worker secrets (docs/SECURITY.md). Each is 32 random bytes, base64 encoded.
 * They go to Cloudflare as Worker secrets and are never printed. The first deploy needs them in a
 * short-lived file in the system temp folder (setup.ts), which is removed when the deploy is done.
 */
export function makeSecrets(): SiteSecrets {
  return { MASTER_KEY: newKey(), FINGERPRINT_KEY: newKey(), BETTER_AUTH_SECRET: newKey() };
}
