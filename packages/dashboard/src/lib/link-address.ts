export type LinkAddress = { ok: true; url: string } | { ok: false; message: string };

const MAX_LENGTH = 2000;
const NOT_USABLE =
  "This address cannot be used. Start it with https://, mailto: or /, or type a site name such as example.com.";

/**
 * Turns what the writer typed into an address a link may have. The server allows only http,
 * https and mailto addresses, a path from the site's root, and a place on the same page
 * (`safeUrl` in packages/editor), and drops every other link. This runs first, so the writer
 * sees the problem in the editor and not after a save.
 */
export function cleanLinkAddress(input: string): LinkAddress {
  const typed = input.trim();
  if (typed === "") return { ok: false, message: "Type a web address." };
  // biome-ignore lint/suspicious/noControlCharactersInRegex: this is the check for them.
  if (typed.length > MAX_LENGTH || /[\u0000-\u0020\u007f-\u009f\\]/.test(typed)) {
    return { ok: false, message: NOT_USABLE };
  }
  if (/^(https?:\/\/|mailto:)[^/\s]/i.test(typed)) return { ok: true, url: typed };
  if (typed.startsWith("/") && !typed.startsWith("//")) return { ok: true, url: typed };
  if (typed.startsWith("#") && typed.length > 1) return { ok: true, url: typed };
  if (/^[^@/:]+@[^@/:]+\.[a-z]{2,}$/i.test(typed)) return { ok: true, url: `mailto:${typed}` };
  // A site name with no scheme: example.com or www.example.com/docs
  if (/^([a-z0-9-]+\.)+[a-z]{2,}([/?#]\S*)?$/i.test(typed)) {
    return { ok: true, url: `https://${typed}` };
  }
  return { ok: false, message: NOT_USABLE };
}
