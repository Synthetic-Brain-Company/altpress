/**
 * Does a click on an email link look like a machine? Company mail scanners and link checkers
 * open every link in an email, so a plain count would show many clicks that no reader made
 * (docs/ANALYTICS.md > What we can and can't measure). These are rules 2 and 3 of that page. The
 * rest (a hidden trap link and a check on the landing page) comes later.
 *
 * Only a coarse fact about the request is used: the browser name and the network owner number.
 * The address of the reader is not read, kept or logged.
 */

// Words that scanners and link checkers put in their browser name. Compared in lower case.
const MACHINE_WORDS = [
  "bot",
  "crawler",
  "spider",
  "scanner",
  "headless",
  "curl/",
  "wget",
  "python",
  "java/",
  "go-http-client",
  "okhttp",
  "libwww",
  "apache-httpclient",
  "proofpoint",
  "barracuda",
  "mimecast",
  "symantec",
  "fireeye",
  "trendmicro",
  "microsoft office",
  "ms-office",
  "safelinks",
];

// Networks that are data centres, not homes or phones: Amazon, Microsoft Azure, Google Cloud,
// DigitalOcean, OVH, Hetzner. A reader's own mail app does not click from there.
const DATA_CENTRE_NETWORKS = new Set([16509, 14618, 8075, 396982, 14061, 16276, 24940]);

/** A click before the send finished, or in the first seconds after it, did not come from a reader. */
export const MIN_SECONDS_AFTER_SEND = 5;

export interface ClickFacts {
  method: string;
  userAgent: string | null;
  /** The number of the network the request came from (Cloudflare gives it). Not an address. */
  network: number | null;
  /** When the issue finished sending. Null while it is still going out. */
  sentAt: Date | null;
  now: Date;
}

/**
 * Does the browser name, or the network, belong to a robot? The same rule counts a click on an
 * email link and a visit to a page (D-171).
 */
export function looksLikeMachineBrowser(userAgent: string | null, network: number | null): boolean {
  const agent = (userAgent ?? "").toLowerCase();
  if (agent === "" || MACHINE_WORDS.some((word) => agent.includes(word))) return true;
  return network !== null && DATA_CENTRE_NETWORKS.has(network);
}

/** `GET` is a click. `HEAD` and the like are checks, and they are never counted as readers. */
export function looksLikeMachine(facts: ClickFacts): boolean {
  if (facts.method !== "GET") return true;
  if (looksLikeMachineBrowser(facts.userAgent, facts.network)) return true;
  if (facts.sentAt === null) return true;
  return facts.now.getTime() - facts.sentAt.getTime() < MIN_SECONDS_AFTER_SEND * 1000;
}
