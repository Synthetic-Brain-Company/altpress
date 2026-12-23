import { fingerprint } from "@altpress/crypto";

/** A preferences link works for one hour. */
export const PREFERENCES_LINK_MINUTES = 60;

const ID = /^sub_[0-9A-Za-z]{24}$/;

/**
 * The code in a preferences link: the reader's ID, the time it stops working, and a signature made
 * with the fingerprint key. Nothing is stored. The signature is for this use only (the text
 * "preferences:" is part of what is signed), so it cannot be used as any other kind of proof.
 */
export async function signPreferencesToken(
  fingerprintKey: string,
  subscriberId: string,
  now: Date = new Date(),
): Promise<string> {
  const expires = now.getTime() + PREFERENCES_LINK_MINUTES * 60_000;
  const payload = `${subscriberId}.${expires}`;
  return `${payload}.${await fingerprint(fingerprintKey, `preferences:${payload}`)}`;
}

function sameText(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let difference = 0;
  for (let i = 0; i < a.length; i += 1) difference |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return difference === 0;
}

/** Who the link is for, or why it does not work. */
export async function readPreferencesToken(
  fingerprintKey: string,
  token: string,
  now: Date = new Date(),
): Promise<{ subscriberId: string } | "expired" | "invalid"> {
  const parts = token.split(".");
  const [subscriberId, expires, signature] = parts;
  if (parts.length !== 3 || !subscriberId || !expires || !signature) return "invalid";
  if (!ID.test(subscriberId) || !/^[0-9]{1,15}$/.test(expires)) return "invalid";
  const expected = await fingerprint(fingerprintKey, `preferences:${subscriberId}.${expires}`);
  if (!sameText(expected, signature)) return "invalid";
  return Number(expires) < now.getTime() ? "expired" : { subscriberId };
}
