import { randomBytes } from "node:crypto";

// A copy of `generateId` in packages/ids, so the published package needs no other AltPress package
// (D-152). `ids.test.ts` checks both make the same kind of ID. Same alphabet and length.
const ALPHABET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
const ID_LENGTH = 24;
const PREFIX_PATTERN = /^[a-z]{3}$/;
// Bytes at or above this value are dropped, so every letter is equally likely.
const LIMIT = 256 - (256 % ALPHABET.length);

/** Makes an entity ID like `usr_` + 24 letters and digits. */
export function generateId(prefix: string): string {
  if (!PREFIX_PATTERN.test(prefix)) {
    throw new Error(`ID prefix must be 3 lowercase letters. Got "${prefix}".`);
  }
  let part = "";
  while (part.length < ID_LENGTH) {
    for (const byte of randomBytes(ID_LENGTH * 2)) {
      if (byte < LIMIT && part.length < ID_LENGTH) part += ALPHABET[byte % ALPHABET.length];
    }
  }
  return `${prefix}_${part}`;
}
