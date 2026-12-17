// Secret storage for AltPress (docs/SECURITY.md > How secrets are stored).
// AES-256-GCM with a fresh 12-byte IV for every value. The table, the column and the row ID
// are bound to the value, so a copy moved to another row fails to decrypt. Uses only Web Crypto.

const KEY_BYTES = 32;
const IV_BYTES = 12;
const MIN_HIDDEN_CHARS = 4;
const SHOWN_CHARS = 4;

/** Where a secret lives. Part of what is signed, so it must match when you decrypt. */
export interface SecretContext {
  table: string;
  column: string;
  rowId: string;
}

/** What goes in the database for one secret. */
export interface EncryptedValue {
  keyVersion: number;
  /** Base64url, 12 bytes. */
  iv: string;
  /** Base64url. The authentication tag is at the end. */
  ciphertext: string;
}

export interface KeyRing {
  /** The version new values are encrypted with. This is the highest version in the ring. */
  readonly currentVersion: number;
  readonly keys: ReadonlyMap<number, Uint8Array>;
}

/**
 * Builds a key ring from master keys. Each key is 32 random bytes, base64 encoded.
 * Add a new version to rotate. Remove an old one only after every value has moved
 * with `reencryptSecret`.
 */
export function createKeyRing(entries: { version: number; key: string }[]): KeyRing {
  if (entries.length === 0) throw new Error("A key ring needs at least one key.");
  const keys = new Map<number, Uint8Array>();
  for (const { version, key } of entries) {
    if (!Number.isInteger(version) || version < 1) {
      throw new Error("A key version must be a whole number of 1 or more.");
    }
    if (keys.has(version)) throw new Error(`Key version ${version} is in the ring twice.`);
    keys.set(version, decodeKey(key));
  }
  return { currentVersion: Math.max(...keys.keys()), keys };
}

export async function encryptSecret(
  ring: KeyRing,
  context: SecretContext,
  plaintext: string,
): Promise<EncryptedValue> {
  const version = ring.currentVersion;
  const key = await importAesKey(ring, version);
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const encrypted = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: contextBytes(context) },
    key,
    new TextEncoder().encode(plaintext),
  );
  return {
    keyVersion: version,
    iv: toBase64Url(iv),
    ciphertext: toBase64Url(new Uint8Array(encrypted)),
  };
}

export async function decryptSecret(
  ring: KeyRing,
  context: SecretContext,
  value: EncryptedValue,
): Promise<string> {
  const key = await importAesKey(ring, value.keyVersion);
  try {
    const decrypted = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: fromBase64(value.iv), additionalData: contextBytes(context) },
      key,
      fromBase64(value.ciphertext),
    );
    return new TextDecoder().decode(decrypted);
  } catch {
    // The reason is not shown on purpose. It could help someone who is guessing.
    throw new Error(
      "Could not decrypt the value. The key, table, column or row is wrong, or the data was changed.",
    );
  }
}

/** Decrypts with the version the value was saved under, then encrypts with the current one. */
export async function reencryptSecret(
  ring: KeyRing,
  context: SecretContext,
  value: EncryptedValue,
): Promise<EncryptedValue> {
  return encryptSecret(ring, context, await decryptSecret(ring, context, value));
}

/**
 * A fixed fingerprint of a value (HMAC-SHA-256), for lookups where the plain value must
 * not be stored. The key is the separate fingerprint key, 32 bytes, base64 encoded.
 */
export async function fingerprint(fingerprintKey: string, value: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    decodeKey(fingerprintKey),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(value));
  return toBase64Url(new Uint8Array(signature));
}

/**
 * The last 4 characters, for the dashboard. A value too short to hide behind them
 * shows nothing, so a short key is never shown whole.
 */
export function lastFour(value: string): string {
  const characters = Array.from(value);
  if (characters.length < SHOWN_CHARS + MIN_HIDDEN_CHARS) return "";
  return characters.slice(-SHOWN_CHARS).join("");
}

async function importAesKey(ring: KeyRing, version: number): Promise<CryptoKey> {
  const bytes = ring.keys.get(version);
  if (!bytes) throw new Error(`Key version ${version} is not in the key ring.`);
  return crypto.subtle.importKey("raw", bytes, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
}

/** A JSON list, so one part can never run into the next ("a"+"bc" is not "ab"+"c"). */
function contextBytes(context: SecretContext): Uint8Array {
  return new TextEncoder().encode(JSON.stringify([context.table, context.column, context.rowId]));
}

function decodeKey(key: string): Uint8Array {
  let bytes: Uint8Array;
  try {
    bytes = fromBase64(key);
  } catch {
    throw new Error(`A key must be ${KEY_BYTES} random bytes, base64 encoded.`);
  }
  if (bytes.length !== KEY_BYTES) throw new Error(`A key must be ${KEY_BYTES} bytes long.`);
  return bytes;
}

function fromBase64(text: string): Uint8Array {
  if (!/^[A-Za-z0-9+/_-]*={0,2}$/.test(text)) throw new Error("Not base64.");
  const standard = text.replace(/=+$/, "").replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(standard + "=".repeat((4 - (standard.length % 4)) % 4));
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
