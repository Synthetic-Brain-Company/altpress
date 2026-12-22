import { fingerprint } from "@altpress/crypto";

/**
 * Keeps one reader from asking for many confirm emails. Counted per reader per day with a key made
 * from the fingerprint key, the date and the IP, so the IP itself is never stored, logged or passed
 * on, and the key cannot be turned back into an IP. The limit is set by the `SUBSCRIBE_LIMITER`
 * binding in the config. Returns true when the reader is over the limit. If the limiter is missing
 * or fails, the sign-up goes on: a reader is never blocked by a fault.
 */
export async function overSubscribeLimit(
  request: Request,
  env: Env,
  today: Date = new Date(),
): Promise<boolean> {
  const address = request.headers.get("cf-connecting-ip");
  if (!address) return false;
  try {
    const day = today.toISOString().slice(0, 10);
    const key = await fingerprint(env.FINGERPRINT_KEY, `subscribe:${day}:${address}`);
    const { success } = await env.SUBSCRIBE_LIMITER.limit({ key });
    return !success;
  } catch {
    console.error("The sign-up limit could not be checked. The sign-up goes on.");
    return false;
  }
}
