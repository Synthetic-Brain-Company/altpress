import type { KeyRing } from "@altpress/crypto";
import type { Db } from "@altpress/db";
import { CoreError } from "./errors";
import { type Actor, assertAllowed } from "./permissions";
import { getSecretStatus, saveSecret, useSecret } from "./secrets";
import { getSetting, readSettingForServer, setSetting } from "./settings";

export const RESEND_KEY_SECRET = "resend.apiKey";
export const RESEND_SEGMENT_SECRET = "resend.segmentId";
export const RESEND_WEBHOOK_SECRET = "resend.webhookSecret";
const FROM_NAME_SETTING = "email.sender.name";
const FROM_ADDRESS_SETTING = "email.sender.address";
const POSTAL_ADDRESS_SETTING = "email.sender.postaladdress";

const MAX_NAME_LENGTH = 80;
const MAX_ADDRESS_LENGTH = 254;
const MAX_POSTAL_LINES = 5;
const MAX_POSTAL_LINE_LENGTH = 120;
const ADDRESS_PATTERN = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/;
// Control characters in a name or address could add a header to an email.
// biome-ignore lint/suspicious/noControlCharactersInRegex: this is the check for them.
const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f]/;

/**
 * What the Email sending screen shows. The key is never here, only its last 4 characters.
 * These three rules are fixed. The screen shows them on and locked (D-026).
 */
export interface EmailSettings {
  connected: boolean;
  keyLastFour: string;
  fromName: string;
  fromAddress: string;
  /** The writer's postal address, up to 5 lines. It is printed in every email to readers (D-088). */
  postalAddress: string;
  segmentId: string;
  rules: {
    doubleOptIn: true;
    oneClickUnsubscribe: true;
    stopAfterHardBounce: true;
  };
}

export interface EmailSettingsChange {
  fromName?: string;
  fromAddress?: string;
  postalAddress?: string;
  segmentId?: string;
}

function text(value: unknown): string {
  return typeof value === "string" ? value : "";
}

export async function getEmailSettings(
  db: Db,
  ring: KeyRing,
  actor: Actor,
): Promise<EmailSettings> {
  assertAllowed(actor, "settings.manage");
  const [key, fromName, fromAddress, postalAddress, segmentId] = await Promise.all([
    getSecretStatus(db, actor, RESEND_KEY_SECRET),
    getSetting(db, actor, FROM_NAME_SETTING),
    getSetting(db, actor, FROM_ADDRESS_SETTING),
    getSetting(db, actor, POSTAL_ADDRESS_SETTING),
    useSecret(db, ring, RESEND_SEGMENT_SECRET),
  ]);
  return {
    connected: key.saved,
    keyLastFour: key.saved ? key.lastFour : "",
    fromName: text(fromName),
    fromAddress: text(fromAddress),
    postalAddress: text(postalAddress),
    segmentId: segmentId ?? "",
    rules: { doubleOptIn: true, oneClickUnsubscribe: true, stopAfterHardBounce: true },
  };
}

/**
 * A postal address is printed in every email, so it is kept as plain lines: 1 to 5 lines, each
 * up to 120 characters, with no control characters. Empty lines are dropped. Returns the lines
 * joined by a new line.
 */
function cleanPostalAddress(value: string): string {
  const lines = value
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "");
  if (
    lines.length === 0 ||
    lines.length > MAX_POSTAL_LINES ||
    lines.some((line) => line.length > MAX_POSTAL_LINE_LENGTH || CONTROL_CHARACTERS.test(line))
  ) {
    throw new CoreError(
      "invalid_input",
      `Enter your postal address in 1 to ${MAX_POSTAL_LINES} lines, such as a street, a city and a country.`,
      "postalAddress",
    );
  }
  return lines.join("\n");
}

/** Saves the fields that were sent. The segment ID is a Resend ID, so it is stored encrypted. */
export async function saveEmailSettings(
  db: Db,
  ring: KeyRing,
  actor: Actor,
  change: EmailSettingsChange,
): Promise<void> {
  assertAllowed(actor, "settings.manage");

  const fromName = change.fromName?.trim();
  if (fromName !== undefined) {
    if (
      fromName.length === 0 ||
      fromName.length > MAX_NAME_LENGTH ||
      CONTROL_CHARACTERS.test(fromName)
    ) {
      throw new CoreError(
        "invalid_input",
        `Enter a sender name of 1 to ${MAX_NAME_LENGTH} characters.`,
        "fromName",
      );
    }
  }
  const fromAddress = change.fromAddress?.trim();
  if (fromAddress !== undefined) {
    if (
      fromAddress.length > MAX_ADDRESS_LENGTH ||
      CONTROL_CHARACTERS.test(fromAddress) ||
      !ADDRESS_PATTERN.test(fromAddress)
    ) {
      throw new CoreError(
        "invalid_input",
        "Enter a full email address, such as hello@example.com.",
        "fromAddress",
      );
    }
  }
  const postalAddress =
    change.postalAddress === undefined ? undefined : cleanPostalAddress(change.postalAddress);
  const segmentId = change.segmentId?.trim();
  if (segmentId !== undefined && (segmentId.length === 0 || CONTROL_CHARACTERS.test(segmentId))) {
    throw new CoreError("invalid_input", "Choose a segment from the list.", "segmentId");
  }

  if (fromName !== undefined) await setSetting(db, actor, FROM_NAME_SETTING, fromName);
  if (fromAddress !== undefined) await setSetting(db, actor, FROM_ADDRESS_SETTING, fromAddress);
  if (postalAddress !== undefined) {
    await setSetting(db, actor, POSTAL_ADDRESS_SETTING, postalAddress);
  }
  if (segmentId !== undefined) {
    await saveSecret(db, ring, actor, RESEND_SEGMENT_SECRET, segmentId, { showLastFour: false });
  }
}

/** Saves the Resend key. The caller must have tested it first. */
export async function saveResendKey(
  db: Db,
  ring: KeyRing,
  actor: Actor,
  apiKey: string,
): Promise<void> {
  await saveSecret(db, ring, actor, RESEND_KEY_SECRET, apiKey);
}

/** What the Worker needs to send mail. Null when the key or the from address is missing. */
export async function loadSendingConfig(
  db: Db,
  ring: KeyRing,
): Promise<{ apiKey: string; from: string } | null> {
  const apiKey = await useSecret(db, ring, RESEND_KEY_SECRET);
  if (!apiKey) return null;
  const [name, address] = await Promise.all([
    readSettingForServer(db, FROM_NAME_SETTING),
    readSettingForServer(db, FROM_ADDRESS_SETTING),
  ]);
  if (typeof address !== "string" || address === "") return null;
  const quoted = typeof name === "string" && name !== "" ? name.replace(/(["\\])/g, "\\$1") : "";
  const from = quoted ? `"${quoted}" <${address}>` : address;
  return { apiKey, from };
}

/** The postal address for the email footer. Empty until the owner saves one. Server code only. */
export async function loadPostalAddress(db: Db): Promise<string> {
  return text(await readSettingForServer(db, POSTAL_ADDRESS_SETTING));
}

/** What the Worker needs to make a Resend contact. Null until the key and the segment are saved. */
export async function loadContactConfig(
  db: Db,
  ring: KeyRing,
): Promise<{ apiKey: string; segmentId: string } | null> {
  const [apiKey, segmentId] = await Promise.all([
    useSecret(db, ring, RESEND_KEY_SECRET),
    useSecret(db, ring, RESEND_SEGMENT_SECRET),
  ]);
  return apiKey && segmentId ? { apiKey, segmentId } : null;
}

/** Saves the signing secret of the Resend webhook. The caller checks its shape first. */
export async function saveResendWebhookSecret(
  db: Db,
  ring: KeyRing,
  actor: Actor,
  signingSecret: string,
): Promise<void> {
  await saveSecret(db, ring, actor, RESEND_WEBHOOK_SECRET, signingSecret);
}

/** For the settings screen: whether the secret is saved, and its last 4 characters. */
export async function getResendWebhookStatus(
  db: Db,
  actor: Actor,
): Promise<{ connected: boolean; secretLastFour: string }> {
  const status = await getSecretStatus(db, actor, RESEND_WEBHOOK_SECRET);
  return status.saved
    ? { connected: true, secretLastFour: status.lastFour }
    : { connected: false, secretLastFour: "" };
}

/** For the webhook route only. Null until the owner saves the secret. */
export async function loadResendWebhookSecret(db: Db, ring: KeyRing): Promise<string | null> {
  return useSecret(db, ring, RESEND_WEBHOOK_SECRET);
}
