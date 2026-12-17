import { createDb, eq, settings } from "@altpress/db";

const DEFAULT_NAME = "AltPress";

/**
 * The name and domain the sign-in page and the side menu show. Both are public.
 * The name is the `site.name` setting. The domain comes from SITE_URL, never from the request.
 */
export async function siteInfo(env: Pick<Env, "DB" | "SITE_URL">) {
  let siteName = DEFAULT_NAME;
  try {
    const [row] = await createDb(env.DB)
      .select()
      .from(settings)
      .where(eq(settings.key, "site.name"));
    const value: unknown = row ? JSON.parse(row.value) : null;
    if (typeof value === "string" && value.trim()) siteName = value.trim();
  } catch {
    // Before the first migration there is no settings table. The default name is fine until then.
  }
  let domain = "";
  try {
    domain = new URL(env.SITE_URL).host;
  } catch {
    // SITE_URL is missing or not a web address. Sign-in reports that on its own.
  }
  return { siteName, domain };
}
