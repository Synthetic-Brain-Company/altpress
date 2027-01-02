import { Alert, Button, buttonClass, Card, Field, Input } from "@altpress/ui";
import { Fingerprint, Mail, MailCheck, SquareArrowOutUpRight } from "lucide-react";
import { type FormEvent, useState } from "react";
import { Logo } from "../components/logo";
import { authClient } from "../lib/auth-client";
import { mailApp } from "../lib/mail-app";

export interface SignInProps {
  siteName: string;
  domain: string;
}

type Step = { name: "form" } | { name: "sent"; email: string };

export function SignIn({ siteName, domain }: SignInProps) {
  const [step, setStep] = useState<Step>({ name: "form" });
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function sendLink(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setProblem(null);
    try {
      const result = await authClient().signIn.magicLink({
        email: email.trim(),
        callbackURL: "/admin/",
      });
      if (result.error) {
        setProblem("We could not send the link. Check the address, then try again.");
      } else {
        setStep({ name: "sent", email: email.trim() });
      }
    } catch {
      setProblem("We could not reach the site. Check your connection, then try again.");
    } finally {
      setBusy(false);
    }
  }

  async function usePasskey() {
    if (busy) return;
    setBusy(true);
    setProblem(null);
    try {
      const result = await authClient().signIn.passkey();
      if (result?.error) {
        setProblem("That passkey did not work. Try the email link instead.");
      } else {
        window.location.assign("/admin/");
      }
    } catch {
      setProblem("That passkey did not work. Try the email link instead.");
    } finally {
      setBusy(false);
    }
  }

  if (step.name === "sent") {
    const app = mailApp(step.email);
    return (
      <main className="flex min-h-screen flex-col items-center justify-center bg-app px-(--page-pad-x)">
        <span className="mb-3 inline-flex size-10 items-center justify-center rounded-full bg-selected text-accent-ink">
          <MailCheck size={18} strokeWidth={1.5} aria-hidden />
        </span>
        <h1 className="text-heading-sm">Check your email</h1>
        <p className="mt-1 max-w-72 text-center text-body-sm text-muted">
          We sent a sign-in link to {step.email}. It works once and lasts 15 minutes.
        </p>
        <a href={app.href} className={`mt-5 ${buttonClass({ kind: "secondary", size: "md" })}`}>
          <SquareArrowOutUpRight size={16} aria-hidden />
          {app.label}
        </a>
        <div className="mt-4">
          <Button kind="ghost" size="sm" onClick={() => setStep({ name: "form" })}>
            Wrong address? Go back
          </Button>
        </div>
      </main>
    );
  }

  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-app px-(--page-pad-x)">
      <Logo name={siteName} size={32} />
      <h1 className="mt-3 text-heading-sm">Sign in to {siteName}</h1>
      <p className="text-caption text-muted">{domain}</p>

      <div className="mt-5 w-full max-w-sm">
        <Card>
          <form onSubmit={sendLink} className="flex flex-col gap-4">
            <Field label="Email" htmlFor="email">
              <Input
                id="email"
                name="email"
                type="email"
                autoComplete="username webauthn"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                aria-describedby={problem ? "sign-in-problem" : undefined}
              />
            </Field>
            {problem ? (
              <div id="sign-in-problem">
                <Alert kind="danger">{problem}</Alert>
              </div>
            ) : null}
            <Button type="submit" kind="primary" icon={Mail} block disabled={busy}>
              Email me a sign-in link
            </Button>

            <div className="flex items-center gap-3 text-caption text-muted">
              <span className="h-px flex-1 bg-subtle" />
              or
              <span className="h-px flex-1 bg-subtle" />
            </div>

            <Button icon={Fingerprint} block onClick={usePasskey} disabled={busy}>
              Use a passkey
            </Button>
            <p className="text-center text-caption text-muted">No passwords to forget.</p>
          </form>
        </Card>
      </div>

      <p className="mt-4 text-caption text-muted">
        Runs on your own Cloudflare account. AltPress is open source.
      </p>
    </main>
  );
}
