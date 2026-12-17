import { describe, expect, it } from "vitest";
import {
  createKeyRing,
  decryptSecret,
  encryptSecret,
  fingerprint,
  lastFour,
  reencryptSecret,
  type SecretContext,
} from "./index";

// Made-up keys for tests. Each is 32 bytes, base64 encoded.
const KEY_1 = "AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8=";
const KEY_2 = "ICEiIyQlJicoKSorLC0uLzAxMjM0NTY3ODk6Ozw9Pj8=";
const KEY_3 = "QEFCQ0RFRkdISUpLTE1OT1BRUlNUVVZXWFlaW1xdXl8=";

const ctx: SecretContext = {
  table: "secrets",
  column: "value",
  rowId: "sec_000000000000000000000001",
};
const ring1 = createKeyRing([{ version: 1, key: KEY_1 }]);
const ring2 = createKeyRing([
  { version: 1, key: KEY_1 },
  { version: 2, key: KEY_2 },
]);

function decode(text: string): Uint8Array {
  const base64 = text.replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
}

function encode(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

describe("createKeyRing", () => {
  it("uses the highest version as the current one", () => {
    expect(ring2.currentVersion).toBe(2);
    expect(ring1.currentVersion).toBe(1);
  });

  it("rejects a key that is not 32 bytes", () => {
    expect(() => createKeyRing([{ version: 1, key: "AAECAw==" }])).toThrow(/32 bytes/);
  });

  it("rejects a key that is not base64", () => {
    expect(() => createKeyRing([{ version: 1, key: "not base64 !!!" }])).toThrow();
  });

  it("rejects an empty list, a bad version and a repeated version", () => {
    expect(() => createKeyRing([])).toThrow();
    expect(() => createKeyRing([{ version: 0, key: KEY_1 }])).toThrow();
    expect(() => createKeyRing([{ version: 1.5, key: KEY_1 }])).toThrow();
    expect(() =>
      createKeyRing([
        { version: 1, key: KEY_1 },
        { version: 1, key: KEY_2 },
      ]),
    ).toThrow();
  });

  it("does not put the key in the error message", () => {
    try {
      createKeyRing([{ version: 1, key: "c2VjcmV0LWtleS10b28tc2hvcnQ=" }]);
      expect.unreachable();
    } catch (error) {
      expect(String(error)).not.toContain("c2VjcmV0LWtleS10b28tc2hvcnQ=");
    }
  });
});

describe("encryptSecret and decryptSecret", () => {
  it("gives back the same text, including unicode", async () => {
    for (const text of ["re_made_up_key_123", "", "नमस्ते 🔑 café"]) {
      const stored = await encryptSecret(ring1, ctx, text);
      expect(await decryptSecret(ring1, ctx, stored)).toBe(text);
    }
  });

  it("stores the key version, a 12-byte IV and no plain text", async () => {
    const stored = await encryptSecret(ring2, ctx, "re_made_up_key_123");
    expect(stored.keyVersion).toBe(2);
    expect(decode(stored.iv)).toHaveLength(12);
    expect(JSON.stringify(stored)).not.toContain("re_made_up_key_123");
  });

  it("uses a fresh IV every time", async () => {
    const ivs = new Set<string>();
    const ciphertexts = new Set<string>();
    for (let i = 0; i < 200; i++) {
      const stored = await encryptSecret(ring1, ctx, "same text");
      ivs.add(stored.iv);
      ciphertexts.add(stored.ciphertext);
    }
    expect(ivs.size).toBe(200);
    expect(ciphertexts.size).toBe(200);
  });

  it("fails with the wrong key", async () => {
    const stored = await encryptSecret(ring1, ctx, "secret");
    const other = createKeyRing([{ version: 1, key: KEY_3 }]);
    await expect(decryptSecret(other, ctx, stored)).rejects.toThrow();
  });

  it("fails when the table, the column or the row is different", async () => {
    const stored = await encryptSecret(ring1, ctx, "secret");
    await expect(decryptSecret(ring1, { ...ctx, table: "other" }, stored)).rejects.toThrow();
    await expect(decryptSecret(ring1, { ...ctx, column: "other" }, stored)).rejects.toThrow();
    await expect(
      decryptSecret(ring1, { ...ctx, rowId: "sec_000000000000000000000002" }, stored),
    ).rejects.toThrow();
  });

  it("does not mix up where one part of the context ends and the next begins", async () => {
    const stored = await encryptSecret(ring1, { table: "a", column: "bc", rowId: "d" }, "secret");
    await expect(
      decryptSecret(ring1, { table: "ab", column: "c", rowId: "d" }, stored),
    ).rejects.toThrow();
  });

  it("fails when the encrypted text or the IV was changed", async () => {
    const stored = await encryptSecret(ring1, ctx, "secret");
    const bytes = decode(stored.ciphertext);
    bytes[0] = (bytes[0] ?? 0) ^ 1;
    await expect(
      decryptSecret(ring1, ctx, { ...stored, ciphertext: encode(bytes) }),
    ).rejects.toThrow();
    const iv = decode(stored.iv);
    iv[0] = (iv[0] ?? 0) ^ 1;
    await expect(decryptSecret(ring1, ctx, { ...stored, iv: encode(iv) })).rejects.toThrow();
  });

  it("fails when the key version is not in the ring", async () => {
    const stored = await encryptSecret(ring2, ctx, "secret");
    await expect(decryptSecret(ring1, ctx, stored)).rejects.toThrow(/version/);
  });

  it("never puts the secret or the key in an error message", async () => {
    const stored = await encryptSecret(ring1, ctx, "re_made_up_key_123");
    try {
      await decryptSecret(ring1, { ...ctx, rowId: "other" }, stored);
      expect.unreachable();
    } catch (error) {
      const text = String(error);
      expect(text).not.toContain("re_made_up_key_123");
      expect(text).not.toContain(KEY_1);
    }
  });
});

describe("key rotation", () => {
  it("still decrypts old values after a new key is added", async () => {
    const old = await encryptSecret(ring1, ctx, "secret");
    expect(await decryptSecret(ring2, ctx, old)).toBe("secret");
  });

  it("reencryptSecret moves a value to the current key", async () => {
    const old = await encryptSecret(ring1, ctx, "secret");
    const moved = await reencryptSecret(ring2, ctx, old);
    expect(moved.keyVersion).toBe(2);
    expect(moved.iv).not.toBe(old.iv);
    expect(await decryptSecret(ring2, ctx, moved)).toBe("secret");
  });

  it("a value on the new key can't be read once the old key is the only one left", async () => {
    const moved = await reencryptSecret(ring2, ctx, await encryptSecret(ring1, ctx, "secret"));
    await expect(decryptSecret(ring1, ctx, moved)).rejects.toThrow();
  });

  it("the old key can be removed after every value has moved", async () => {
    const moved = await reencryptSecret(ring2, ctx, await encryptSecret(ring1, ctx, "secret"));
    const onlyNew = createKeyRing([{ version: 2, key: KEY_2 }]);
    expect(await decryptSecret(onlyNew, ctx, moved)).toBe("secret");
  });
});

describe("fingerprint", () => {
  const fpKey = KEY_3;

  it("gives the same answer for the same input", async () => {
    expect(await fingerprint(fpKey, "contact_123")).toBe(await fingerprint(fpKey, "contact_123"));
  });

  it("gives a different answer for another value or another key", async () => {
    const a = await fingerprint(fpKey, "contact_123");
    expect(await fingerprint(fpKey, "contact_124")).not.toBe(a);
    expect(await fingerprint(KEY_1, "contact_123")).not.toBe(a);
  });

  it("does not contain the value", async () => {
    expect(await fingerprint(fpKey, "contact_123")).not.toContain("contact_123");
  });

  it("is 32 bytes, URL safe", async () => {
    const result = await fingerprint(fpKey, "x");
    expect(result).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(decode(result)).toHaveLength(32);
  });

  it("rejects a key that is not 32 bytes", async () => {
    await expect(fingerprint("AAECAw==", "x")).rejects.toThrow(/32 bytes/);
  });
});

describe("lastFour", () => {
  it("shows only the last 4 characters", () => {
    expect(lastFour("re_made_up_key_1234")).toBe("1234");
  });

  it("shows nothing for a value too short to hide", () => {
    expect(lastFour("abcd")).toBe("");
    expect(lastFour("abcdefg")).toBe("");
    expect(lastFour("")).toBe("");
  });

  it("shows 4 characters once at least 8 are hidden behind them", () => {
    expect(lastFour("abcdefgh")).toBe("efgh");
  });
});
