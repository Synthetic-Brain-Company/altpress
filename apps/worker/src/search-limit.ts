import { fingerprint } from "@altpress/crypto";

const TOO_MANY = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>Too many searches</title></head>
<body style="font-family: system-ui, sans-serif; max-width: 36rem; margin: 4rem auto; padding: 0 1.25rem; line-height: 1.5">
<h1>Too many searches</h1>
<p>Please wait a minute, then try again.</p>
<p><a href="/">Back to the home page</a></p>
</body>
</html>`;

/**
 * Keeps one reader from running endless searches (each one is a database query). Only a search with
 * words in it is counted. The count is per reader per day, but the reader's IP address is never
 * stored, logged or passed on as it is: the rate limiter only sees a hash made from the IP, the
 * date and the fingerprint key, so the key changes every day and cannot be turned back into an IP.
 * The limit itself (how many, how long) is set by the `SEARCH_LIMITER` binding in the config.
 *
 * It gives a `429` page when a reader is over the limit, otherwise `null` and the search goes on.
 * If the limiter is missing or fails, the search goes on too. A reader is never blocked by a fault.
 */
export async function limitSearch(
  request: Request,
  env: Env,
  today: Date = new Date(),
): Promise<Response | null> {
  const url = new URL(request.url);
  if (url.pathname !== "/search" || !(url.searchParams.get("q") ?? "").trim()) return null;
  // Without an address (local development) readers cannot be told apart, so nobody is counted.
  const address = request.headers.get("cf-connecting-ip");
  if (!address) return null;
  try {
    const day = today.toISOString().slice(0, 10);
    const key = await fingerprint(env.FINGERPRINT_KEY, `search:${day}:${address}`);
    const { success } = await env.SEARCH_LIMITER.limit({ key });
    if (success) return null;
  } catch {
    console.error("The search limit could not be checked. The search goes on.");
    return null;
  }
  return new Response(TOO_MANY, {
    status: 429,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "retry-after": "60",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
    },
  });
}
