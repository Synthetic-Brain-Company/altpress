import { Button } from "@react-email/button";
import { Heading } from "@react-email/heading";
import { render } from "@react-email/render";
import { Text } from "@react-email/text";
import { EmailFrame } from "./frame";
import { MAIL, safeWebUrl } from "./look";

export interface TransactionalInput {
  siteName: string;
  logoUrl?: string | undefined;
  preview: string;
  heading: string;
  /** Short paragraphs of plain text. Never read as HTML. */
  paragraphs: string[];
  /** The one thing the reader should do. Left out when the address is not http or https. */
  button?: { label: string; url: string } | undefined;
  postalAddress?: string | undefined;
  stopUrl?: string | undefined;
}

/**
 * The HTML of a mail that answers one action by one person: confirm a subscription, open a sign-in
 * link, change email choices. One look for every site (D-182). The caller keeps the plain-text
 * version, which every mail also carries.
 */
export async function renderTransactional(input: TransactionalInput): Promise<string> {
  const buttonUrl = safeWebUrl(input.button?.url);
  const html = await render(
    <EmailFrame
      siteName={input.siteName}
      logoUrl={input.logoUrl}
      preview={input.preview}
      postalAddress={input.postalAddress}
      stopUrl={input.stopUrl}
    >
      <Heading
        as="h1"
        style={{
          margin: "0 0 16px",
          fontSize: 24,
          fontWeight: 600,
          lineHeight: "32px",
          color: MAIL.ink,
        }}
      >
        {input.heading}
      </Heading>
      {input.paragraphs.map((paragraph) => (
        <Text
          key={paragraph}
          style={{ margin: "0 0 16px", fontSize: 16, lineHeight: "26px", color: MAIL.ink }}
        >
          {paragraph}
        </Text>
      ))}
      {input.button && buttonUrl ? (
        <>
          <Button
            href={buttonUrl}
            style={{
              display: "inline-block",
              margin: "8px 0 16px",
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
            {input.button.label}
          </Button>
          <Text style={{ margin: 0, fontSize: 13, lineHeight: "20px", color: MAIL.muted }}>
            If the button does not work, copy this address into your browser:
          </Text>
          <Text
            style={{
              margin: 0,
              fontSize: 13,
              lineHeight: "20px",
              color: MAIL.muted,
              wordBreak: "break-all",
            }}
          >
            {buttonUrl}
          </Text>
        </>
      ) : null}
    </EmailFrame>,
  );
  // React Email writes the old XHTML doctype, which holds a w3.org address. A mail to a reader
  // carries only our own addresses (tests/privacy), so it gets the plain doctype.
  return html.replace(/^<!DOCTYPE[^>]*>/i, "<!DOCTYPE html>");
}
