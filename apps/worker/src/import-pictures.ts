/**
 * Copies a picture from an old site into AltPress. The address comes from imported HTML, so it is
 * untrusted. The Worker fetches only from Substack's own picture hosts, over https, with no
 * password in the address, follows at most 3 redirects (each checked again), gives up after 10
 * seconds and stops reading at the size limit. It never sends a cookie or a key.
 */

const EXACT_HOSTS = new Set(["substackcdn.com", "substack-post-media.s3.amazonaws.com"]);
const HOST_ENDINGS = [".substack.com", ".substackcdn.com"];
export const MAX_REDIRECTS = 3;
export const FETCH_TIMEOUT_MS = 10_000;

function allowedHost(host: string): boolean {
  return EXACT_HOSTS.has(host) || HOST_ENDINGS.some((ending) => host.endsWith(ending));
}

/**
 * The address to fetch, or null. A Substack picture is often wrapped:
 * `https://substackcdn.com/image/fetch/w_1456,f_auto/https%3A%2F%2Fsubstack-post-media...jpg`.
 * The wrapper may turn the picture into a type we cannot read, so the original is fetched instead.
 */
export function pictureSource(value: string): URL | null {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.username !== "" || url.password !== "") return null;
  if (url.port !== "" || !allowedHost(url.hostname)) return null;
  const wrapped = url.pathname.indexOf("/https%3A%2F%2F");
  if (url.hostname === "substackcdn.com" && wrapped >= 0) {
    try {
      const inner = decodeURIComponent(url.pathname.slice(wrapped + 1)) + url.search;
      const original = pictureSource(inner);
      if (original && original.hostname !== "substackcdn.com") return original;
    } catch {
      // A bad escape: use the wrapped address as it is.
    }
  }
  return url;
}

/**
 * The rule for a WordPress export: pictures come only from the old site's own address, which the
 * export file names. A relative address is read against that site. Plain http is upgraded to
 * https, nothing with a port, a password or an IP address is fetched, and a redirect to another
 * host is refused. Returns null when the site address cannot be used.
 */
export function sitePictureSource(siteUrl: string): ((value: string) => URL | null) | null {
  let site: URL;
  try {
    site = new URL(siteUrl);
  } catch {
    return null;
  }
  const host = site.hostname.toLowerCase().replace(/^www\./, "");
  if (!["http:", "https:"].includes(site.protocol) || !host.includes(".")) return null;
  if (host.includes(":") || /^[\d.]+$/.test(host)) return null;
  return (value) => {
    let url: URL;
    try {
      url = new URL(value, site);
    } catch {
      return null;
    }
    if (url.protocol === "http:") url.protocol = "https:";
    if (url.protocol !== "https:" || url.username !== "" || url.password !== "") return null;
    if (url.port !== "" || url.hostname.toLowerCase().replace(/^www\./, "") !== host) return null;
    return url;
  };
}

/** Reads the body, and stops as soon as it is bigger than the limit. */
async function readLimited(response: Response, limit: number): Promise<Uint8Array | null> {
  const length = Number(response.headers.get("content-length"));
  if (Number.isFinite(length) && length > limit) {
    await response.body?.cancel();
    return null;
  }
  if (!response.body) return null;
  const reader = response.body.getReader();
  const parts: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > limit) {
      await reader.cancel();
      return null;
    }
    parts.push(value);
  }
  const bytes = new Uint8Array(total);
  let at = 0;
  for (const part of parts) {
    bytes.set(part, at);
    at += part.byteLength;
  }
  return bytes;
}

/** The picture's bytes, or null when it cannot be fetched safely. Never throws. */
export async function fetchPicture(
  value: string,
  limit: number,
  fetchFn: typeof fetch = fetch,
  source: (value: string) => URL | null = pictureSource,
): Promise<{ bytes: Uint8Array; filename: string } | null> {
  try {
    let url = source(value);
    for (let hop = 0; url && hop <= MAX_REDIRECTS; hop += 1) {
      const response = await fetchFn(url.toString(), {
        redirect: "manual",
        headers: { accept: "image/*" },
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });
      if (response.status >= 300 && response.status < 400) {
        const next = response.headers.get("location");
        url = next ? source(new URL(next, url).toString()) : null;
        continue;
      }
      if (!response.ok) return null;
      const bytes = await readLimited(response, limit);
      if (!bytes || bytes.byteLength === 0) return null;
      return { bytes, filename: decodeURIComponent(url.pathname.split("/").pop() ?? "picture") };
    }
  } catch {
    // Any failure means the picture is left out. The post still comes in.
  }
  return null;
}
