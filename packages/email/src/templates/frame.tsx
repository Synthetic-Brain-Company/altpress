import { Body } from "@react-email/body";
import { Container } from "@react-email/container";
import { Head } from "@react-email/head";
import { Html } from "@react-email/html";
import { Img } from "@react-email/img";
import { Link } from "@react-email/link";
import { Preview } from "@react-email/preview";
import { Section } from "@react-email/section";
import { Text } from "@react-email/text";
import type { ReactNode } from "react";
import { MAIL, safeWebUrl } from "./look";

export interface FrameProps {
  siteName: string;
  /** The owner's logo, when there is one. The name is its alt text. */
  logoUrl?: string | undefined;
  /** The short line some inboxes show next to the subject. Not shown in the email itself. */
  preview: string;
  /** The sender's postal address, one line per `\n`. Plain text, never read as HTML. */
  postalAddress?: string | undefined;
  /** The one-click stop address. When it is set, the footer shows a stop link. */
  stopUrl?: string | undefined;
  /** Goes in the head, before the body. The newsletter puts its post rules here. */
  head?: ReactNode;
  /** Replaces the footer under the name, for a mail that needs its own links. */
  footer?: ReactNode;
  children: ReactNode;
}

/** The header, the white card and the footer that every AltPress email shares. */
export function EmailFrame({
  siteName,
  logoUrl,
  preview,
  postalAddress,
  stopUrl,
  head,
  footer,
  children,
}: FrameProps) {
  const logo = safeWebUrl(logoUrl);
  const stop = safeWebUrl(stopUrl);
  const addressLines = (postalAddress ?? "")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "");
  return (
    <Html lang="en">
      <Head>
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="color-scheme" content="light" />
        <meta name="supported-color-schemes" content="light" />
        {head}
      </Head>
      <Preview>{preview}</Preview>
      <Body
        style={{
          margin: 0,
          padding: "32px 12px",
          backgroundColor: MAIL.backdrop,
          fontFamily: MAIL.font,
          color: MAIL.ink,
        }}
      >
        <Container style={{ maxWidth: MAIL.width, margin: "0 auto" }}>
          <Section style={{ padding: "0 4px 16px" }}>
            {logo ? (
              <Img src={logo} alt={siteName} height={40} style={{ height: 40, width: "auto" }} />
            ) : (
              <Text
                style={{
                  margin: 0,
                  fontSize: 18,
                  fontWeight: 600,
                  lineHeight: "28px",
                  color: MAIL.ink,
                }}
              >
                {siteName}
              </Text>
            )}
          </Section>
          <Section
            style={{
              backgroundColor: MAIL.paper,
              border: `1px solid ${MAIL.line}`,
              borderRadius: 12,
              padding: "32px 28px",
            }}
          >
            {children}
          </Section>
          <Section style={{ padding: "20px 4px 0" }}>
            {footer ?? (
              <>
                <Text style={{ margin: 0, fontSize: 13, lineHeight: "20px", color: MAIL.muted }}>
                  {siteName}
                </Text>
                {addressLines.map((line) => (
                  <Text
                    key={line}
                    style={{ margin: 0, fontSize: 13, lineHeight: "20px", color: MAIL.muted }}
                  >
                    {line}
                  </Text>
                ))}
                {stop ? (
                  <Text
                    style={{
                      margin: "12px 0 0",
                      fontSize: 13,
                      lineHeight: "20px",
                      color: MAIL.muted,
                    }}
                  >
                    Do not want these emails?{" "}
                    <Link href={stop} style={{ color: MAIL.muted, textDecoration: "underline" }}>
                      Stop them here
                    </Link>
                    .
                  </Text>
                ) : null}
              </>
            )}
          </Section>
        </Container>
      </Body>
    </Html>
  );
}
