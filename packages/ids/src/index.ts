import { customAlphabet } from "nanoid";

const ALPHABET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
const ID_LENGTH = 24;
const PREFIX_PATTERN = /^[a-z]{3}$/;

const randomPart = customAlphabet(ALPHABET, ID_LENGTH);

/** Makes an entity ID like `pst_` + 24 letters and digits. IDs are opaque text. */
export function generateId(prefix: string): string {
  if (!PREFIX_PATTERN.test(prefix)) {
    throw new Error(`ID prefix must be 3 lowercase letters. Got "${prefix}".`);
  }
  return `${prefix}_${randomPart()}`;
}
