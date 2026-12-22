import type { KeyRing } from "@altpress/crypto";
import type { Db } from "@altpress/db";
import { RESEND_KEY_SECRET } from "./email-settings";
import { CoreError } from "./errors";
import { type Actor, assertAllowed } from "./permissions";
import { useSecret } from "./secrets";
import { readSettingForServer } from "./settings";

/** The part of a Resend domain this check reads. */
export interface SenderDomain {
  name: string;
  status: string;
}

export type SenderCheckState =
  "ok" | "not_verified" | "unknown_domain" | "test_domain" | "not_set_up";

/** What the writer sees before a send. `message` is one plain sentence. It never holds the key. */
export interface SenderCheck {
  state: SenderCheckState;
  /** The domain of the sender address. Empty when there is no address yet. */
  domain: string;
  message: string;
}

/** Resend's shared test domain. It only delivers to the address of the Resend account itself. */
const TEST_DOMAIN = "resend.dev";

function domainOf(address: string): string {
  const at = address.lastIndexOf("@");
  return at === -1
    ? ""
    : address
        .slice(at + 1)
        .trim()
        .toLowerCase();
}

/** The words for a Resend status that is not `verified`. */
function statusWords(status: string): string {
  switch (status) {
    case "pending":
    case "not_started":
      return "is not verified yet. Add the DNS records Resend shows you, then wait for it to check them";
    case "failed":
    case "temporary_failure":
      return "failed Resend's check. Look at its DNS records in Resend";
    default:
      return "is not verified in Resend";
  }
}

/**
 * Works out whether the saved sender address is on a domain that Resend has verified. This is
 * advice only: it blocks nothing, because Resend has the last word and a wrong guess here must not
 * stop a good send. Only an Owner or an Editor (a person who may send) can ask. `listDomains` asks
 * Resend with the saved key. The key is read here and handed over, and is not kept.
 */
export async function checkSenderDomain(
  db: Db,
  ring: KeyRing,
  actor: Actor,
  listDomains: (apiKey: string) => Promise<SenderDomain[]>,
): Promise<SenderCheck> {
  assertAllowed(actor, "issues.send");
  if (actor.type !== "user") {
    throw new CoreError("not_allowed", "You do not have permission to do this.");
  }
  const [apiKey, address] = await Promise.all([
    useSecret(db, ring, RESEND_KEY_SECRET),
    readSettingForServer(db, "email.sender.address"),
  ]);
  const domain = typeof address === "string" ? domainOf(address) : "";
  if (!apiKey || domain === "") {
    return {
      state: "not_set_up",
      domain,
      message: "Add your Resend key and a sender address in Settings, Email sending.",
    };
  }
  if (domain === TEST_DOMAIN) {
    return {
      state: "test_domain",
      domain,
      message:
        "resend.dev is for tests. Resend only delivers it to your own address. Use an address on your own domain to email readers.",
    };
  }
  const found = (await listDomains(apiKey)).find((item) => item.name.toLowerCase() === domain);
  if (!found) {
    return {
      state: "unknown_domain",
      domain,
      message: `Resend does not list ${domain} as one of your domains. Add it in Resend, or change the sender address, or the email may be refused.`,
    };
  }
  if (found.status !== "verified") {
    return {
      state: "not_verified",
      domain,
      message: `${domain} ${statusWords(found.status)}. Until then Resend may refuse the email.`,
    };
  }
  return { state: "ok", domain, message: `${domain} is verified in Resend.` };
}
