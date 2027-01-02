import { Link } from "@react-email/link";
import { Text } from "@react-email/text";
import { Fragment } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { EmailFrame } from "./frame";
import { MAIL, POST_CSS, safeWebUrl } from "./look";

/** What the frame needs. It matches `EmailFrameParts` in the editor package, plus the logo. */
export interface NewsletterParts {
  title: string;
  siteName: string;
  preview: string;
  origin: string;
  postUrl: string;
  addressLines: string[];
  /** The post as email HTML, from our own renderer. Braces are already written as codes. */
  bodyHtml: string;
  /** Resend's placeholder for each reader's own one-click unsubscribe address. */
  unsubscribeUrl: string;
  logoUrl?: string | undefined;
}

const SMALL = { margin: 0, fontSize: 13, lineHeight: "20px", color: MAIL.muted } as const;
const FOOT_LINK = { color: MAIL.muted, textDecoration: "underline" } as const;

/**
 * The whole page of a newsletter issue: the AltPress frame, the title, the post and a footer with
 * the reader's own choices and unsubscribe links. Synchronous, so the editor can call it while it
 * cleans the post. The same look for every site (D-182).
 *
 * Resend fills in anything written as `{{{name}}}`, so every brace in a name, title or address is
 * written as a code here. The post body arrives with its braces already held. Only the unsubscribe
 * placeholder keeps its braces. The style block is left alone.
 */
export function newsletterFrame(parts: NewsletterParts): string {
  const web = safeWebUrl(parts.postUrl) ?? parts.postUrl;
  const page = renderToStaticMarkup(
    <EmailFrame
      siteName={parts.siteName}
      logoUrl={parts.logoUrl}
      preview={parts.preview}
      head={
        <>
          <title>{parts.title}</title>
          <style dangerouslySetInnerHTML={{ __html: POST_CSS }} />
        </>
      }
      footer={
        <>
          <Text style={SMALL}>You get this email because you signed up for {parts.siteName}.</Text>
          {parts.addressLines.length > 0 ? (
            <Text style={{ ...SMALL, margin: "8px 0 0" }}>
              {parts.addressLines.map((line, index) => (
                <Fragment key={line}>
                  {index > 0 ? <br /> : null}
                  {line}
                </Fragment>
              ))}
            </Text>
          ) : null}
          <Text style={{ ...SMALL, margin: "12px 0 0" }}>
            <Link href={`${parts.origin}/preferences`} style={FOOT_LINK}>
              Email choices
            </Link>
            {" · "}
            <Link href={parts.unsubscribeUrl} style={FOOT_LINK}>
              Unsubscribe
            </Link>
          </Text>
        </>
      }
    >
      <h1
        style={{
          margin: "0 0 20px",
          fontSize: 28,
          lineHeight: "36px",
          fontWeight: 600,
          color: MAIL.ink,
        }}
      >
        <a href={web} style={{ color: MAIL.ink, textDecoration: "none" }}>
          {parts.title}
        </a>
      </h1>
      <div className="post" dangerouslySetInnerHTML={{ __html: parts.bodyHtml }} />
      <div style={{ paddingTop: 12 }}>
        <a
          href={web}
          style={{
            display: "inline-block",
            padding: "12px 20px",
            backgroundColor: MAIL.brand,
            color: MAIL.onBrand,
            borderRadius: 8,
            fontSize: 16,
            fontWeight: 600,
            lineHeight: "24px",
            textDecoration: "none",
          }}
        >
          Read it on the web
        </a>
      </div>
    </EmailFrame>,
  );
  // A line break is written `<br>`, as the editor writes it.
  return `<!DOCTYPE html>${holdBraces(page, parts.unsubscribeUrl).replaceAll("<br/>", "<br>")}`;
}

/** Writes every `{` outside the style block as a code, except inside the unsubscribe placeholder. */
function holdBraces(html: string, keep: string): string {
  return html
    .split(/(<style[\s\S]*?<\/style>)/)
    .map((piece) =>
      piece.startsWith("<style")
        ? piece
        : piece
            .split(keep)
            .map((part) => part.replaceAll("{", "&#123;"))
            .join(keep),
    )
    .join("");
}
