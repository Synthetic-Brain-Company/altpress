import { fingerprint } from "@altpress/crypto";

/** The one sign-in route that sends an email. Compared without case and without a closing slash. */
export function isMagicLinkRequest(request: Request): boolean {
  if (request.method !== "POST") return false;
  const path = new URL(request.url).pathname.toLowerCase().replace(/\/+$/, "");
  return path === "/auth/sign-in/magic-link";
}

/** The email in a sign-in request, or null when the body is not one we can read. */
async function emailOf(request: Request): Promise<string | null> {
  try {
    const body: unknown = await request.clone().json();
    const email =
      body && typeof body === "object" && "email" in body && typeof body.email === "string"
        ? body.email.trim().toLowerCase()
        : "";
    return email === "" ? null : email;
  } catch {
    return null;
  }
}

/**
 * Keeps one person from making the site send many sign-in emails to the same address (D-147). Each
 * request is counted per IP address and email address together, with a key made from the
 * fingerprint key, so neither is ever stored, logged or passed on in plain form. The limit is set
 * by the `SIGNIN_LIMITER` binding in the config. Returns true when the request is over the limit.
 * If the limiter is missing or fails, sign-in goes on: a person is never locked out by a fault.
 */
export async function overSignInLimit(
  request: Request,
  env: Env,
  today: Date = new Date(),
): Promise<boolean> {
  if (!isMagicLinkRequest(request)) return false;
  const email = await emailOf(request);
  if (email === null) return false;
  try {
    const day = today.toISOString().slice(0, 10);
    const address = request.headers.get("cf-connecting-ip") ?? "no-address";
    const key = await fingerprint(env.FINGERPRINT_KEY, `signin:${day}:${address}:${email}`);
    const { success } = await env.SIGNIN_LIMITER.limit({ key });
    return !success;
  } catch {
    console.error("The sign-in limit could not be checked. The sign-in goes on.");
    return false;
  }
}
