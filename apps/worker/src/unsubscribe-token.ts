import { fingerprint } from "@altpress/crypto";

const ID = /^sub_[0-9A-Za-z]{24}$/;

/**
 * The code in the "stop these emails" link of the confirm email: the person's ID and a signature
 * made with the fingerprint key. It has no end date: an unsubscribe link must keep working. The
 * signature is for this use only ("unsubscribe:" is part of what is signed), so it cannot be used
 * as a preferences link or any other proof. Nothing is stored.
 */
export async function signUnsubscribeToken(
  fingerprintKey: string,
  subscriberId: string,
): Promise<string> {
  return `${subscriberId}.${await fingerprint(fingerprintKey, `unsubscribe:${subscriberId}`)}`;
}

function sameText(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let difference = 0;
  for (let i = 0; i < a.length; i += 1) difference |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return difference === 0;
}

/** Who the link is for, or null when it is not one of ours. */
export async function readUnsubscribeToken(
  fingerprintKey: string,
  token: string,
): Promise<string | null> {
  const parts = token.split(".");
  const [subscriberId, signature] = parts;
  if (parts.length !== 2 || !subscriberId || !signature || !ID.test(subscriberId)) return null;
  const expected = await fingerprint(fingerprintKey, `unsubscribe:${subscriberId}`);
  return sameText(expected, signature) ? subscriberId : null;
}
