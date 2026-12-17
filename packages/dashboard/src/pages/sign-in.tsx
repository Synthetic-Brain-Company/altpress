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
      <main className="flex min-h-screen flex-col items-center justify-center bg-app px-4">
        <span className="mb-3 inline-flex size-10 items-center justify-center rounded-full bg-selected text-accent-ink">
          <MailCheck size={18} strokeWidth={1.5} aria-hidden />
        </span>
        <h1 className="text-base font-semibold">Check your email</h1>
        <p className="mt-1 max-w-72 text-center text-[13px] text-muted">
          We sent a sign-in link to {step.email}. It works once and lasts 15 minutes.
        </p>
        <a
          href={app.href}
          className="mt-5 flex h-9 items-center gap-2 rounded-md border border-control bg-raised px-3 text-[13px] font-medium"
        >
          <SquareArrowOutUpRight size={14} aria-hidden />
          {app.label}
        </a>
        <button
          type="button"
          onClick={() => setStep({ name: "form" })}
          className="mt-4 text-xs text-accent-ink hover:underline"
        >
          Wrong address? Go back
        </button>
      </main>
    );
  }

  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-app px-4">
      <Logo name={siteName} size={32} />
      <h1 className="mt-3 text-base font-semibold">Sign in to {siteName}</h1>
      <p className="text-xs text-muted">{domain}</p>

      <form
        onSubmit={sendLink}
        className="mt-5 w-full max-w-[360px] rounded-lg border border-subtle bg-raised p-4 shadow-1"
      >
        <label htmlFor="email" className="mb-1 block text-xs font-medium">
          Email
        </label>
        <input
          id="email"
          name="email"
          type="email"
          autoComplete="username webauthn"
          required
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          aria-describedby={problem ? "sign-in-problem" : undefined}
          className="h-9 w-full rounded-md border border-control bg-raised px-2 text-base text-ink placeholder:text-placeholder md:text-[13px]"
        />
        {problem ? (
          <p
            id="sign-in-problem"
            role="alert"
            className="mt-2 rounded-md border border-danger-border bg-danger-tint px-2 py-1.5 text-xs text-danger-ink"
          >
            {problem}
          </p>
        ) : null}
        <button
          type="submit"
          disabled={busy}
          className="mt-3 flex h-9 w-full items-center justify-center gap-2 rounded-md bg-accent text-[13px] font-medium text-on-accent hover:bg-accent-hover disabled:opacity-70"
        >
          <Mail size={14} aria-hidden />
          Email me a sign-in link
        </button>

        <div className="my-3 flex items-center gap-3 text-xs text-muted">
          <span className="h-px flex-1 bg-subtle" />
          or
          <span className="h-px flex-1 bg-subtle" />
        </div>

        <button
          type="button"
          onClick={usePasskey}
          disabled={busy}
          className="flex h-9 w-full items-center justify-center gap-2 rounded-md border border-control bg-raised text-[13px] font-medium hover:bg-hover disabled:opacity-70"
        >
          <Fingerprint size={14} aria-hidden />
          Use a passkey
        </button>
        <p className="mt-3 text-center text-xs text-muted">No passwords to forget.</p>
      </form>

      <p className="mt-4 text-xs text-muted">
        Runs on your own Cloudflare account. AltPress is open source.
      </p>
    </main>
  );
}
