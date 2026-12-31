import type { SiteCode } from "./settings-api";

/** Each code box holds at most this many characters. The server checks it too. */
export const MAX_SITE_CODE_LENGTH = 10_000;
const GA_ID = /^G-[A-Z0-9]{4,12}$/;
const GTM_ID = /^GTM-[A-Z0-9]{4,10}$/;

/**
 * Before launch (D-146) the Tag Manager box and the three code boxes are hidden. The server
 * refuses text in them and reader pages ignore what is saved. Turn this on again only when the
 * server allows them again.
 */
export const OWN_CODE_SWITCHED_ON = false;

export const CODE_FIELDS = ["gaId", "gtmId", "head", "bodyStart", "bodyEnd"] as const;
const CUSTOM_FIELDS = ["head", "bodyStart", "bodyEnd"] as const;

/** A problem with an ID, in plain words, or null when it is fine or empty. */
export function idProblem(field: "gaId" | "gtmId", value: string): string | null {
  const text = value.trim();
  if (text === "") return null;
  if (field === "gaId") {
    return GA_ID.test(text)
      ? null
      : "A Google Analytics ID looks like G-ABC123XYZ: G, a dash, then 4 to 12 capital letters or numbers.";
  }
  return GTM_ID.test(text)
    ? null
    : "A Google Tag Manager ID looks like GTM-ABC123: GTM, a dash, then 4 to 10 capital letters or numbers.";
}

/** Only the fields that differ from what is saved. */
export function codeDiff(saved: SiteCode, form: SiteCode): Partial<SiteCode> {
  const diff: Partial<SiteCode> = {};
  for (const field of CODE_FIELDS) {
    if (form[field].trim() !== saved[field]) diff[field] = form[field].trim();
  }
  return diff;
}

export function codeChanged(saved: SiteCode, form: SiteCode): boolean {
  return Object.keys(codeDiff(saved, form)).length > 0;
}

/** True when Tag Manager or a code box has a saved value (kept, but not used before launch). */
export function hasSavedSwitchedOffCode(code: SiteCode): boolean {
  return code.gtmId !== "" || CUSTOM_FIELDS.some((field) => code[field] !== "");
}

/** True when any of the three code boxes has text. Then the page rules are widened. */
export function hasCustomCode(code: SiteCode): boolean {
  return CUSTOM_FIELDS.some((field) => code[field].trim() !== "");
}

/**
 * True when the form adds or changes code in a box, which needs a tick before it can be saved.
 * Clearing a box, or changing only an ID, needs none.
 */
export function needsAcknowledgement(saved: SiteCode, form: SiteCode): boolean {
  return CUSTOM_FIELDS.some(
    (field) => form[field].trim() !== "" && form[field].trim() !== saved[field],
  );
}

/** Whether the form can be saved: something changed, the IDs are fine, nothing is too long, and the tick is there if needed. */
export function canSaveCode(saved: SiteCode, form: SiteCode, acknowledged: boolean): boolean {
  if (!codeChanged(saved, form)) return false;
  if (idProblem("gaId", form.gaId) !== null || idProblem("gtmId", form.gtmId) !== null) {
    return false;
  }
  if (CUSTOM_FIELDS.some((field) => form[field].trim().length > MAX_SITE_CODE_LENGTH)) return false;
  return !needsAcknowledgement(saved, form) || acknowledged;
}
