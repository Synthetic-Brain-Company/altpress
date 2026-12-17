import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Check, CircleCheck, Cloud, ExternalLink, KeyRound } from "lucide-react";
import { type FormEvent, type ReactNode, useState } from "react";
import { Logo } from "../components/logo";
import { ApiProblem, settingsApi } from "../lib/settings-api";
import { progressPercent, stepStates, WIZARD_STEPS } from "../lib/setup-wizard";

const FIELD =
  "h-9 w-full rounded-md border border-control bg-raised px-2 text-base text-ink placeholder:text-placeholder md:text-[13px]";
const SECONDARY_BUTTON =
  "flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-control bg-raised px-3 text-[13px] font-medium text-ink hover:bg-hover disabled:opacity-60";
const DISABLED_BUTTON =
  "flex h-8 items-center gap-1.5 rounded-md border border-control bg-raised px-3 text-[13px] font-medium text-placeholder";

function problemText(error: unknown): string {
  return error instanceof ApiProblem
    ? error.message
    : "Something went wrong. Reload the page and try again.";
}

function StepList({ current, skipped }: { current: number; skipped: ReadonlySet<number> }) {
  const states = stepStates(current, skipped);
  return (
    <ol aria-label="Setup steps" className="space-y-4">
      {WIZARD_STEPS.map((step, index) => {
        const state = states[index];
        return (
          <li key={step.title} className="flex items-start gap-3 text-[13px]">
            <span
              aria-hidden
              className={`mt-px flex size-[18px] shrink-0 items-center justify-center rounded-full border text-[10px] font-medium ${
                state === "done"
                  ? "border-success-border bg-success-tint text-success-ink"
                  : state === "current"
                    ? "border-accent text-accent-ink"
                    : "border-control text-muted"
              }`}
            >
              {state === "done" ? <Check size={11} /> : index + 1}
            </span>
            <span className={state === "current" ? "font-medium" : "text-muted"}>
              {step.title}
              <span className="block text-xs font-normal">
                {state === "done"
                  ? "Done"
                  : state === "skipped"
                    ? "Skipped"
                    : state === "current"
                      ? "In progress"
                      : ""}
              </span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function Problem({ children }: { children: ReactNode }) {
  return (
    <p
      role="alert"
      className="mt-2 rounded-md border border-danger-border bg-danger-tint px-2 py-1.5 text-xs text-danger-ink"
    >
      {children}
    </p>
  );
}

/** Step 3. The key is tested with Resend, then stored encrypted. It is never shown again. */
function ResendStep({
  connected,
  lastFour,
  apiKey,
  onKey,
  problem,
}: {
  connected: boolean;
  lastFour: string;
  apiKey: string;
  onKey: (value: string) => void;
  problem: string | null;
}) {
  return (
    <div className="space-y-5 text-[13px]">
      <div>
        <p className="font-medium">1. Make a free Resend account</p>
        <a
          href="https://resend.com"
          target="_blank"
          rel="noopener noreferrer"
          className={`${SECONDARY_BUTTON} mt-2 inline-flex`}
        >
          <ExternalLink size={14} aria-hidden />
          Open resend.com
        </a>
      </div>
      <div>
        <label htmlFor="wizard-key" className="font-medium">
          2. Create an API key with full access and paste it here
        </label>
        <div className="relative mt-2">
          <KeyRound size={14} aria-hidden className="absolute top-2.5 left-2 text-muted" />
          <input
            id="wizard-key"
            type="password"
            autoComplete="off"
            spellCheck={false}
            value={apiKey}
            onChange={(event) => onKey(event.target.value)}
            placeholder={connected ? "Paste a new key to replace it" : "re_…"}
            aria-describedby="wizard-key-help"
            className={`${FIELD} pl-7`}
          />
        </div>
        <p id="wizard-key-help" className="mt-1 text-xs text-muted">
          We test the key, then store it encrypted. You can replace it later.
        </p>
        {problem ? <Problem>{problem}</Problem> : null}
      </div>
      <div>
        <p className="font-medium">3. Add the records at your domain host</p>
        <div className="mt-2 rounded-md bg-element p-3 text-xs text-muted">
          <p>
            Resend gives you three records to add where you manage your domain. You can see their
            status in Settings, under Email sending. Adding them for you with one click comes in a
            later release.
          </p>
          <button
            type="button"
            disabled
            title="This comes in a later release"
            className={`${DISABLED_BUTTON} mt-2`}
          >
            <Cloud size={14} aria-hidden />
            Add records on Cloudflare
          </button>
        </div>
      </div>
      {connected ? (
        <p
          role="status"
          className="flex items-start gap-2 rounded-md border border-success-border bg-success-tint p-3 text-xs text-ink"
        >
          <CircleCheck size={14} aria-hidden className="mt-px shrink-0 text-success-ink" />
          <span>
            <span className="block font-medium">Key works</span>
            Your Resend account is connected{lastFour ? `, key ending ${lastFour}` : ""}.
          </span>
        </p>
      ) : null}
    </div>
  );
}

/** The first-run wizard. It shows until the owner finishes it or skips to the end. */
export function SetupWizard({ siteName, domain }: { siteName: string; domain: string }) {
  const client = useQueryClient();
  const state = useQuery({ queryKey: ["setup"], queryFn: settingsApi.setup });
  const [step, setStep] = useState(0);
  const [skipped, setSkipped] = useState<ReadonlySet<number>>(new Set());
  const [name, setName] = useState<string | null>(null);
  const [apiKey, setApiKey] = useState("");
  const [problem, setProblem] = useState<string | null>(null);

  const saveName = useMutation({ mutationFn: settingsApi.saveSiteName });
  const saveKey = useMutation({ mutationFn: settingsApi.saveKey });
  const finish = useMutation({ mutationFn: settingsApi.completeSetup });
  const busy = saveName.isPending || saveKey.isPending || finish.isPending;

  if (state.isPending) {
    return <p className="p-8 text-[13px] text-muted">Loading setup…</p>;
  }
  if (state.isError) {
    return (
      <p role="alert" className="p-8 text-[13px] text-danger-ink">
        {problemText(state.error)}{" "}
        <button type="button" onClick={() => state.refetch()} className="underline">
          Try again
        </button>
      </p>
    );
  }

  const nameValue = name ?? (state.data.name || siteName);
  const last = step === WIZARD_STEPS.length - 1;
  const current = WIZARD_STEPS[step];
  const connected = state.data.resendConnected;

  function go(next: number) {
    setProblem(null);
    setStep(Math.min(Math.max(next, 0), WIZARD_STEPS.length - 1));
  }

  async function leaveWizard(to = "/admin/") {
    await finish.mutateAsync();
    // A full load, so the new name shows in the side menu.
    window.location.assign(to);
  }

  async function next(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setProblem(null);
    try {
      if (step === 0) {
        await saveName.mutateAsync(nameValue);
        await client.invalidateQueries({ queryKey: ["setup"] });
      } else if (step === 2 && apiKey.trim() !== "") {
        // Test the key and save it. The note shows, and the next press goes on.
        await saveKey.mutateAsync(apiKey.trim());
        setApiKey("");
        await client.invalidateQueries({ queryKey: ["setup"] });
        return;
      }
      if (last) {
        await leaveWizard();
        return;
      }
      go(step + 1);
    } catch (error) {
      setProblem(problemText(error));
    }
  }

  function skip() {
    setSkipped((current) => new Set(current).add(step));
    go(step + 1);
  }

  const primary = busy
    ? "Working…"
    : last
      ? "Finish setup"
      : step === 2 && apiKey.trim() !== ""
        ? "Test and save key"
        : step === 0 || (step === 2 && !connected)
          ? "Save and continue"
          : "Continue";

  return (
    <div className="flex min-h-screen flex-col bg-app">
      <header className="flex h-[52px] shrink-0 items-center gap-3 border-b border-subtle px-6">
        <Logo name="AltPress" size={20} />
        <h1 className="text-[13px] font-medium">Set up AltPress</h1>
        <div className="flex-1" />
        <div
          role="progressbar"
          aria-label="Setup progress"
          aria-valuemin={1}
          aria-valuemax={WIZARD_STEPS.length}
          aria-valuenow={step + 1}
          className="h-1 w-48 overflow-hidden rounded-full bg-element"
        >
          <div className="h-full bg-accent" style={{ width: `${progressPercent(step)}%` }} />
        </div>
        <p className="text-xs text-muted">
          Step {step + 1} of {WIZARD_STEPS.length}
        </p>
      </header>

      <form onSubmit={next} className="mx-auto flex w-full max-w-[760px] flex-1 flex-col px-6">
        <div className="flex flex-1 gap-12 py-10">
          <nav aria-label="Steps" className="w-48 shrink-0">
            <StepList current={step} skipped={skipped} />
          </nav>
          <section className="min-w-0 flex-1" aria-labelledby="step-title">
            <h2 id="step-title" className="text-lg font-semibold">
              {current?.title}
            </h2>
            <p className="mt-1 mb-5 text-[13px] text-muted">{current?.why}</p>

            {step === 0 ? (
              <div className="text-[13px]">
                <label htmlFor="wizard-name" className="mb-1 block text-xs font-medium">
                  Publication name
                </label>
                <input
                  id="wizard-name"
                  value={nameValue}
                  maxLength={80}
                  required
                  onChange={(event) => setName(event.target.value)}
                  className={FIELD}
                />
                {problem ? <Problem>{problem}</Problem> : null}
              </div>
            ) : null}

            {step === 1 ? (
              <div className="space-y-3 text-[13px]">
                <p>
                  Your site is at{" "}
                  <span className="font-medium">{domain || "your Cloudflare address"}</span>.
                  Connecting your own domain comes in a later release. You can skip this for now.
                </p>
                <button
                  type="button"
                  disabled
                  title="This comes in a later release"
                  className={DISABLED_BUTTON}
                >
                  Connect a domain
                </button>
              </div>
            ) : null}

            {step === 2 ? (
              <ResendStep
                connected={connected}
                lastFour={state.data.resendLastFour}
                apiKey={apiKey}
                onKey={setApiKey}
                problem={problem}
              />
            ) : null}

            {step === 3 ? (
              <div className="space-y-3 text-[13px]">
                <p>
                  Importing from Substack or WordPress comes in a later release. You can skip this
                  for now.
                </p>
                <button
                  type="button"
                  disabled
                  title="This comes in a later release"
                  className={DISABLED_BUTTON}
                >
                  Import posts
                </button>
              </div>
            ) : null}

            {step === 4 ? (
              <div className="space-y-3 text-[13px]">
                <p>
                  An agent can draft posts and emails for you. It cannot publish, send or delete on
                  its own. Those always wait for your approval.
                </p>
                <p>
                  When you want a tool like Claude to work with your site, make a key under{" "}
                  <a
                    href="/admin/settings/keys"
                    onClick={(event) => {
                      event.preventDefault();
                      leaveWizard("/admin/settings/keys").catch((error) =>
                        setProblem(problemText(error)),
                      );
                    }}
                    className="text-accent-ink underline"
                  >
                    Settings, Agent keys and API
                  </a>
                  .
                </p>
                {problem ? <Problem>{problem}</Problem> : null}
              </div>
            ) : null}
          </section>
        </div>

        <footer className="flex items-center gap-3 border-t border-subtle py-4">
          <button
            type="button"
            onClick={() => go(step - 1)}
            disabled={step === 0 || busy}
            className={SECONDARY_BUTTON}
          >
            <ArrowLeft size={14} aria-hidden />
            Back
          </button>
          <div className="flex-1" />
          {!last ? (
            <button
              type="button"
              onClick={skip}
              disabled={busy}
              className="text-[13px] text-muted hover:text-ink disabled:opacity-60"
            >
              Skip for now
            </button>
          ) : null}
          <button
            type="submit"
            disabled={busy || (step === 0 && nameValue.trim() === "")}
            className="flex h-9 items-center rounded-md bg-accent px-4 text-[13px] font-medium text-on-accent hover:bg-accent-hover disabled:opacity-60"
          >
            {primary}
          </button>
        </footer>
      </form>
    </div>
  );
}
