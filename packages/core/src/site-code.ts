import type { Db } from "@altpress/db";
import { CoreError } from "./errors";
import { type Actor, assertAllowed } from "./permissions";
import { getSetting, readSettingForServer, setSetting } from "./settings";

/** Each code box holds at most this many characters. */
export const MAX_SITE_CODE_LENGTH = 10_000;
/** A Google Analytics 4 measurement ID, like G-ABC123XYZ. */
export const GA_ID_PATTERN = /^G-[A-Z0-9]{4,12}$/;
/** A Google Tag Manager container ID, like GTM-ABC123. */
export const GTM_ID_PATTERN = /^GTM-[A-Z0-9]{4,10}$/;

const SETTING_KEY = "site.code";

/**
 * Google IDs and code for the reader site (D-142). Every field is text and empty means off. `head`
 * goes at the end of `<head>`, `bodyStart` right after `<body>` and `bodyEnd` before `</body>`.
 * The code is the owner's own and runs in every reader's browser, so only the Owner can read or
 * change it.
 */
export interface SiteCode {
  gaId: string;
  gtmId: string;
  head: string;
  bodyStart: string;
  bodyEnd: string;
}

export const DEFAULT_SITE_CODE: SiteCode = {
  gaId: "",
  gtmId: "",
  head: "",
  bodyStart: "",
  bodyEnd: "",
};

const FIELDS = ["gaId", "gtmId", "head", "bodyStart", "bodyEnd"] as const;

/**
 * Reads a saved value. Anything odd falls back to empty, so a bad row never breaks a page. An ID
 * that does not match its pattern is dropped, so nothing unchecked is ever put in a script.
 */
function normalise(value: unknown): SiteCode {
  const saved =
    typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};
  const text = (field: (typeof FIELDS)[number], limit: number): string => {
    const raw = saved[field];
    return typeof raw === "string" && raw.length <= limit ? raw : "";
  };
  const gaId = text("gaId", 40);
  const gtmId = text("gtmId", 40);
  return {
    gaId: GA_ID_PATTERN.test(gaId) ? gaId : "",
    gtmId: GTM_ID_PATTERN.test(gtmId) ? gtmId : "",
    head: text("head", MAX_SITE_CODE_LENGTH),
    bodyStart: text("bodyStart", MAX_SITE_CODE_LENGTH),
    bodyEnd: text("bodyEnd", MAX_SITE_CODE_LENGTH),
  };
}

/** For the Owner's settings screen. Only a person can read it. */
export async function getSiteCode(db: Db, actor: Actor): Promise<SiteCode> {
  assertAllowed(actor, "settings.manage");
  return normalise(await getSetting(db, actor, SETTING_KEY));
}

/** For the public site, which has no signed-in person. */
export async function readSiteCodeForServer(db: Db): Promise<SiteCode> {
  return normalise(await readSettingForServer(db, SETTING_KEY));
}

/** Saves the fields that were sent and keeps the rest. An empty string clears a field. */
export async function saveSiteCode(
  db: Db,
  actor: Actor,
  change: Partial<SiteCode>,
): Promise<SiteCode> {
  assertAllowed(actor, "settings.manage");
  if (actor.type !== "user") {
    throw new CoreError("not_allowed", "Only a person can change the code on the site.");
  }
  const current = await getSiteCode(db, actor);
  const next: SiteCode = { ...current };
  for (const field of FIELDS) {
    const sent = change[field];
    if (sent === undefined) continue;
    if (typeof sent !== "string") {
      throw new CoreError("invalid_input", "Send text.", field);
    }
    const value = sent.trim();
    if (field === "gaId" && value !== "" && !GA_ID_PATTERN.test(value)) {
      throw new CoreError(
        "invalid_input",
        "A Google Analytics ID looks like G-ABC123XYZ: G, a dash, then 4 to 12 capital letters or numbers.",
        field,
      );
    }
    if (field === "gtmId" && value !== "" && !GTM_ID_PATTERN.test(value)) {
      throw new CoreError(
        "invalid_input",
        "A Google Tag Manager ID looks like GTM-ABC123: GTM, a dash, then 4 to 10 capital letters or numbers.",
        field,
      );
    }
    if (value.length > MAX_SITE_CODE_LENGTH) {
      throw new CoreError(
        "invalid_input",
        `Keep this to ${MAX_SITE_CODE_LENGTH.toLocaleString("en-US")} characters or fewer.`,
        field,
      );
    }
    // A null character can cut a page short in some programs.
    if (value.includes("\u0000")) {
      throw new CoreError("invalid_input", "Remove the null character from this text.", field);
    }
    next[field] = value;
  }
  await setSetting(db, actor, SETTING_KEY, next);
  return next;
}

/**
 * Before launch (D-146) the Tag Manager ID and the three code boxes are switched off: a script
 * there can act as the signed-in owner, because the dashboard and the API share the site's address.
 * Saved values are kept in the database, and reader pages ignore them.
 */
export const SWITCHED_OFF_SITE_CODE_FIELDS = ["gtmId", "head", "bodyStart", "bodyEnd"] as const;

/** What a reader page may use: the saved code without the switched off fields. */
export function withoutSwitchedOffCode(code: SiteCode): SiteCode {
  return { ...code, gtmId: "", head: "", bodyStart: "", bodyEnd: "" };
}

/**
 * Checks a change that came in over the API. A switched off field with text is refused with a
 * plain message. An empty one is dropped, so it cannot clear a value that is kept.
 */
export function refuseSwitchedOffCode(change: Partial<SiteCode>): Partial<SiteCode> {
  const allowed = { ...change };
  for (const field of SWITCHED_OFF_SITE_CODE_FIELDS) {
    const sent = allowed[field];
    if (sent === undefined) continue;
    if (typeof sent === "string" && sent.trim() !== "") {
      throw new CoreError(
        "invalid_input",
        "Google Tag Manager and your own code are switched off for now, because a script there could act as you. Use the Google Analytics ID instead.",
        field,
      );
    }
    delete allowed[field];
  }
  return allowed;
}
