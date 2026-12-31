import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Info, TriangleAlert } from "lucide-react";
import { type FormEvent, useEffect, useState } from "react";
import { ApiProblem, type SiteCode, settingsApi } from "../lib/settings-api";
import {
  canSaveCode,
  codeChanged,
  codeDiff,
  hasCustomCode,
  hasSavedSwitchedOffCode,
  idProblem,
  MAX_SITE_CODE_LENGTH,
  needsAcknowledgement,
  OWN_CODE_SWITCHED_ON,
} from "../lib/site-code";

const FIELD =
  "h-9 w-full rounded-md border border-control bg-raised px-2 text-base text-ink placeholder:text-placeholder md:text-[13px]";
const AREA =
  "min-h-28 w-full rounded-md border border-control bg-raised p-2 text-[13px] text-ink placeholder:text-placeholder";

function problemText(error: unknown): string {
  return error instanceof ApiProblem
    ? error.message
    : "Something went wrong. Reload the page and try again.";
}

const BOXES = [
  {
    key: "head",
    label: "Header",
    where: "Goes at the end of the page's head. Use it for site verification tags and styles.",
  },
  {
    key: "bodyStart",
    label: "Body start",
    where: "Goes right after the body tag opens. Use it for things that must come first.",
  },
  {
    key: "bodyEnd",
    label: "Body end",
    where: "Goes just before the body tag closes. Use it for chat boxes and most scripts.",
  },
] as const;

/** The pages that get the code, and the ones that never do. Shown on the screen so nobody has to guess. */
export const CODE_PAGES = {
  with: "the home page, posts, pages, tags, categories, search and the page-not-found page",
  without: "the admin, sign-in, confirm and preferences pages, the feeds, and the emails you send",
} as const;

/**
 * Settings > Site code (D-142). The Owner adds a Google Analytics ID, a Google Tag Manager ID, or
 * code for the header and the body of the reader site. Owner only. A code box widens the security
 * rules of every reader page, so the screen says so and asks for a tick before it saves.
 */
export function SiteCodePage({ initial = null }: { initial?: SiteCode | null }) {
  const client = useQueryClient();
  const saved = useQuery({
    queryKey: ["settings", "site-code"],
    queryFn: settingsApi.siteCode,
    ...(initial ? { initialData: initial } : {}),
  });
  const [form, setForm] = useState<SiteCode | null>(initial);
  const [acknowledged, setAcknowledged] = useState(false);

  useEffect(() => {
    if (saved.data) setForm(saved.data);
  }, [saved.data]);

  const save = useMutation({
    mutationFn: (change: Partial<SiteCode>) => settingsApi.saveSiteCode(change),
    onSuccess: (code) => {
      client.setQueryData(["settings", "site-code"], code);
      setAcknowledged(false);
    },
  });

  if (saved.isPending || (saved.isSuccess && !form)) {
    return <p className="text-[13px] text-muted">Loading the site code…</p>;
  }
  if (saved.isError || !form || !saved.data) {
    return (
      <p
        role="alert"
        className="rounded-md border border-danger-border bg-danger-tint px-2 py-1.5 text-xs text-danger-ink"
      >
        {problemText(saved.error)}{" "}
        <button type="button" onClick={() => saved.refetch()} className="underline">
          Try again
        </button>
      </p>
    );
  }

  const code = form;
  const set = (key: keyof SiteCode, value: string) => setForm({ ...code, [key]: value });
  const dirty = codeChanged(saved.data, code);
  const mustTick = needsAcknowledgement(saved.data, code);
  const canSave = canSaveCode(saved.data, code, acknowledged) && !save.isPending;
  const gaProblem = idProblem("gaId", code.gaId);
  const gtmProblem = OWN_CODE_SWITCHED_ON ? idProblem("gtmId", code.gtmId) : null;

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!canSave || !saved.data) return;
    save.mutate(codeDiff(saved.data, code));
  }

  return (
    <form onSubmit={submit} className="max-w-2xl space-y-5" aria-labelledby="site-code-title">
      <div>
        <h2 id="site-code-title" className="text-lg font-semibold">
          Site code
        </h2>
        <p className="mt-1 text-[13px] text-muted">
          {OWN_CODE_SWITCHED_ON
            ? "Add Google Analytics, Google Tag Manager, or your own code to the pages your readers see."
            : "Add Google Analytics to the pages your readers see."}
        </p>
      </div>

      <p className="flex items-start gap-2 rounded-md border border-subtle bg-raised px-3 py-2 text-xs text-ink">
        <Info size={14} aria-hidden className="mt-0.5 shrink-0" />
        <span>
          Google tools set cookies and see your readers' IP addresses. Readers in the EU and India
          may need to agree first. AltPress has no consent banner yet, so this is your duty. The
          code runs on {CODE_PAGES.with}. It never runs on {CODE_PAGES.without}.
        </span>
      </p>

      <fieldset className="space-y-3">
        <legend className="text-[13px] font-medium">Google</legend>
        <div>
          <label htmlFor="ga-id" className="mb-1 block text-xs font-medium">
            Google Analytics ID
          </label>
          <input
            id="ga-id"
            className={FIELD}
            value={code.gaId}
            onChange={(event) => set("gaId", event.target.value)}
            placeholder="G-ABC123XYZ"
            autoComplete="off"
            spellCheck={false}
            aria-invalid={gaProblem !== null}
            aria-describedby={gaProblem ? "ga-id-problem" : undefined}
          />
          {gaProblem ? (
            <p id="ga-id-problem" className="mt-1 text-xs text-danger-ink">
              {gaProblem}
            </p>
          ) : null}
        </div>
        {OWN_CODE_SWITCHED_ON ? (
          <div>
            <label htmlFor="gtm-id" className="mb-1 block text-xs font-medium">
              Google Tag Manager ID
            </label>
            <input
              id="gtm-id"
              className={FIELD}
              value={code.gtmId}
              onChange={(event) => set("gtmId", event.target.value)}
              placeholder="GTM-ABC123"
              autoComplete="off"
              spellCheck={false}
              aria-invalid={gtmProblem !== null}
              aria-describedby={gtmProblem ? "gtm-id-problem" : undefined}
            />
            {gtmProblem ? (
              <p id="gtm-id-problem" className="mt-1 text-xs text-danger-ink">
                {gtmProblem}
              </p>
            ) : null}
          </div>
        ) : null}
        {OWN_CODE_SWITCHED_ON && code.gaId.trim() !== "" && code.gtmId.trim() !== "" ? (
          <p className="text-xs text-muted">
            You set both. If your Tag Manager container also sends Google Analytics, each visit is
            counted twice.
          </p>
        ) : null}
        <p className="text-xs text-muted">
          Leave a field empty to turn it off. AltPress adds Google's start-up code for you.
        </p>
      </fieldset>

      {OWN_CODE_SWITCHED_ON ? (
        <>
          <fieldset className="space-y-3">
            <legend className="text-[13px] font-medium">Your own code</legend>
            {BOXES.map((box) => (
              <div key={box.key}>
                <label htmlFor={`code-${box.key}`} className="mb-1 block text-xs font-medium">
                  {box.label}
                </label>
                <textarea
                  id={`code-${box.key}`}
                  className={AREA}
                  value={code[box.key]}
                  onChange={(event) => set(box.key, event.target.value)}
                  maxLength={MAX_SITE_CODE_LENGTH}
                  spellCheck={false}
                  autoComplete="off"
                  aria-describedby={`code-${box.key}-help`}
                />
                <p id={`code-${box.key}-help`} className="mt-1 text-xs text-muted">
                  {box.where}
                </p>
              </div>
            ))}
          </fieldset>

          {hasCustomCode(code) ? (
            <p className="flex items-start gap-2 rounded-md border border-danger-border bg-danger-tint px-3 py-2 text-xs text-danger-ink">
              <TriangleAlert size={14} aria-hidden className="mt-0.5 shrink-0" />
              <span>
                Your own code makes the security rules of every reader page wider: scripts from any
                https address are allowed. Only paste code you trust. A mistake can break your
                pages. To fix it, empty the box and save.
              </span>
            </p>
          ) : null}

          {mustTick ? (
            <label className="flex items-start gap-2 text-[13px]">
              <input
                type="checkbox"
                checked={acknowledged}
                onChange={(event) => setAcknowledged(event.target.checked)}
                className="mt-0.5 size-4 accent-[var(--accent)]"
              />
              I understand this code runs on every page my readers see.
            </label>
          ) : null}
        </>
      ) : hasSavedSwitchedOffCode(saved.data) ? (
        <p className="flex items-start gap-2 rounded-md border border-subtle bg-raised px-3 py-2 text-xs text-ink">
          <Info size={14} aria-hidden className="mt-0.5 shrink-0" />
          <span>
            Your site has Google Tag Manager or your own code saved from before. It is switched off
            and does not run on your pages. Nothing was deleted.
          </span>
        </p>
      ) : null}

      {save.isError ? (
        <p
          role="alert"
          className="rounded-md border border-danger-border bg-danger-tint px-2 py-1.5 text-xs text-danger-ink"
        >
          {problemText(save.error)}
        </p>
      ) : null}
      {save.isSuccess && !dirty ? (
        <p role="status" className="text-xs text-success-ink">
          Saved. Your pages show the change within a few seconds.
        </p>
      ) : null}
      <button
        type="submit"
        disabled={!canSave}
        className="flex h-9 items-center rounded-md bg-accent px-4 text-[13px] font-medium text-on-accent hover:bg-accent-hover disabled:opacity-50"
      >
        {save.isPending ? "Saving…" : "Save site code"}
      </button>
    </form>
  );
}
