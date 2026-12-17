/** Where the "Open ..." button on the sent page goes. Gmail has a known address, others use mailto. */
export function mailApp(email: string): { label: string; href: string } {
  const host = email.split("@")[1]?.toLowerCase();
  if (host === "gmail.com" || host === "googlemail.com") {
    return { label: "Open Gmail", href: "https://mail.google.com" };
  }
  return { label: "Open your email app", href: "mailto:" };
}
