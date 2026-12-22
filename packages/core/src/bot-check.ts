import type { KeyRing } from "@altpress/crypto";
import type { Db } from "@altpress/db";
import { CoreError } from "./errors";
import { type Actor, assertAllowed } from "./permissions";
import { getSecretStatus, saveSecret, useSecret } from "./secrets";
import { getSetting, readSettingForServer, setSetting } from "./settings";

export const BOT_CHECK_SECRET = "botCheck.secretKey";
const SITE_KEY_SETTING = "botcheck.sitekey";
const KEY_FORMAT = /^[0-9A-Za-z_-]{8,200}$/;

/** What the screen shows. The secret key is never here, only its last 4 characters. */
export interface BotCheckSettings {
  /** True when both keys are saved. The sign-up form then asks for a Turnstile check. */
  enabled: boolean;
  siteKey: string;
  secretLastFour: string;
}

export async function getBotCheck(db: Db, actor: Actor): Promise<BotCheckSettings> {
  assertAllowed(actor, "settings.manage");
  const [siteKey, secret] = await Promise.all([
    getSetting(db, actor, SITE_KEY_SETTING),
    getSecretStatus(db, actor, BOT_CHECK_SECRET),
  ]);
  const key = typeof siteKey === "string" ? siteKey : "";
  return {
    enabled: key !== "" && secret.saved,
    siteKey: key,
    secretLastFour: secret.saved ? secret.lastFour : "",
  };
}

/** Saves the Turnstile keys. The caller must have tested the secret key first. The secret is stored encrypted. */
export async function saveBotCheck(
  db: Db,
  ring: KeyRing,
  actor: Actor,
  input: { siteKey: string; secretKey: string },
): Promise<void> {
  assertAllowed(actor, "settings.manage");
  const siteKey = input.siteKey.trim();
  const secretKey = input.secretKey.trim();
  if (!KEY_FORMAT.test(siteKey)) {
    throw new CoreError(
      "invalid_input",
      "Paste the site key from Cloudflare Turnstile.",
      "siteKey",
    );
  }
  if (!KEY_FORMAT.test(secretKey)) {
    throw new CoreError(
      "invalid_input",
      "Paste the secret key from Cloudflare Turnstile.",
      "secretKey",
    );
  }
  await saveSecret(db, ring, actor, BOT_CHECK_SECRET, secretKey);
  await setSetting(db, actor, SITE_KEY_SETTING, siteKey);
}

/** Turns the check off. The sign-up form works without it. The saved secret stays encrypted and unused. */
export async function turnOffBotCheck(db: Db, actor: Actor): Promise<void> {
  assertAllowed(actor, "settings.manage");
  await setSetting(db, actor, SITE_KEY_SETTING, "");
}

/** The keys the Worker needs to run a check, or null when the check is off. Server code only. */
export async function loadBotCheck(
  db: Db,
  ring: KeyRing,
): Promise<{ siteKey: string; secretKey: string } | null> {
  const siteKey = await readSettingForServer(db, SITE_KEY_SETTING);
  if (typeof siteKey !== "string" || siteKey === "") return null;
  const secretKey = await useSecret(db, ring, BOT_CHECK_SECRET);
  return secretKey ? { siteKey, secretKey } : null;
}
