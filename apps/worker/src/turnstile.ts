const SITEVERIFY = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

interface Answer {
  success?: boolean;
  "error-codes"?: string[];
}

async function ask(secret: string, token: string, fetchFn: typeof fetch): Promise<Answer | null> {
  try {
    // The visitor's IP address is not sent (it is optional). AltPress never handles a reader's IP.
    const res = await fetchFn(SITEVERIFY, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ secret, response: token }),
      signal: AbortSignal.timeout(5000),
    });
    return (await res.json()) as Answer;
  } catch {
    return null;
  }
}

/** `unavailable` means Cloudflare could not be reached. The sign-up then waits: it never lets a check pass by default. */
export async function verifyTurnstile(
  secret: string,
  token: string,
  fetchFn: typeof fetch = fetch,
): Promise<"passed" | "failed" | "unavailable"> {
  if (token === "" || token.length > 2048) return "failed";
  const answer = await ask(secret, token, fetchFn);
  if (!answer) return "unavailable";
  return answer.success === true ? "passed" : "failed";
}

/**
 * Tests a secret key before it is saved. Turnstile answers `invalid-input-secret` for a wrong
 * secret, and a different error (about the token) for a right one when the token is made up.
 */
export async function checkTurnstileSecret(
  secret: string,
  fetchFn: typeof fetch = fetch,
): Promise<"valid" | "invalid" | "unavailable"> {
  const answer = await ask(secret, "altpress-key-check", fetchFn);
  if (!answer) return "unavailable";
  return answer["error-codes"]?.includes("invalid-input-secret") ? "invalid" : "valid";
}
