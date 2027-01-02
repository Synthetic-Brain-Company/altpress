/**
 * The one look of every AltPress email. It is the same for every site and every reader theme
 * (D-182). Email apps ignore style sheets and most fonts, so the values are plain and inline.
 */
export const MAIL = {
  ink: "#1a1a1a",
  muted: "#5c5c66",
  paper: "#ffffff",
  backdrop: "#f5f4f1",
  line: "#e6e4de",
  brand: "#3f37bd",
  onBrand: "#ffffff",
  font: "Inter, -apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
  width: 560,
} as const;

/** A web address that is safe to put in a link or a picture: http or https only. */
export function safeWebUrl(value: string | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null;
  } catch {
    return null;
  }
}
