import {
  Alert,
  Button,
  Card,
  CardHeader,
  Checkbox,
  Field,
  Input,
  SectionHeader,
  Skeleton,
  Textarea,
} from "@altpress/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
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
    return (
      <>
        <p className="sr-only">Loading the site code…</p>
        <Skeleton rows={3} />
      </>
    );
  }
  if (saved.isError || !form || !saved.data) {
    return (
      <Alert
        kind="danger"
        actions={
          <Button size="sm" onClick={() => saved.refetch()}>
            Try again
          </Button>
        }
      >
        {problemText(saved.error)}
      </Alert>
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
    <form onSubmit={submit} className="flex flex-col gap-6" aria-labelledby="site-code-title">
      <SectionHeader
        id="site-code-title"
        title="Site code"
        description={
          OWN_CODE_SWITCHED_ON
            ? "Add Google Analytics, Google Tag Manager, or your own code to the pages your readers see."
            : "Add Google Analytics to the pages your readers see."
        }
      />

      <Alert kind="info">
        Google tools set cookies and see your readers' IP addresses. Readers in the EU and India may
        need to agree first. AltPress has no consent banner yet, so this is your duty. The code runs
        on {CODE_PAGES.with}. It never runs on {CODE_PAGES.without}.
      </Alert>

      <Card>
        <fieldset className="flex flex-col gap-4">
          <legend className="sr-only">Google</legend>
          <CardHeader title="Google" />
          <Field label="Google Analytics ID" htmlFor="ga-id" error={gaProblem ?? undefined}>
            <Input
              id="ga-id"
              value={code.gaId}
              onChange={(event) => set("gaId", event.target.value)}
              placeholder="G-ABC123XYZ"
              autoComplete="off"
              spellCheck={false}
              aria-invalid={gaProblem !== null}
            />
          </Field>
          {OWN_CODE_SWITCHED_ON ? (
            <Field label="Google Tag Manager ID" htmlFor="gtm-id" error={gtmProblem ?? undefined}>
              <Input
                id="gtm-id"
                value={code.gtmId}
                onChange={(event) => set("gtmId", event.target.value)}
                placeholder="GTM-ABC123"
                autoComplete="off"
                spellCheck={false}
                aria-invalid={gtmProblem !== null}
              />
            </Field>
          ) : null}
          {OWN_CODE_SWITCHED_ON && code.gaId.trim() !== "" && code.gtmId.trim() !== "" ? (
            <p className="text-caption text-muted">
              You set both. If your Tag Manager container also sends Google Analytics, each visit is
              counted twice.
            </p>
          ) : null}
          <p className="text-caption text-muted">
            Leave a field empty to turn it off. AltPress adds Google's start-up code for you.
          </p>
        </fieldset>
      </Card>

      {OWN_CODE_SWITCHED_ON ? (
        <>
          <Card>
            <fieldset className="flex flex-col gap-4">
              <legend className="sr-only">Your own code</legend>
              <CardHeader title="Your own code" />
              {BOXES.map((box) => (
                <Field key={box.key} label={box.label} htmlFor={`code-${box.key}`} help={box.where}>
                  <Textarea
                    id={`code-${box.key}`}
                    value={code[box.key]}
                    onChange={(event) => set(box.key, event.target.value)}
                    maxLength={MAX_SITE_CODE_LENGTH}
                    spellCheck={false}
                    autoComplete="off"
                  />
                </Field>
              ))}
            </fieldset>
          </Card>

          {hasCustomCode(code) ? (
            <Alert kind="danger">
              Your own code makes the security rules of every reader page wider: scripts from any
              https address are allowed. Only paste code you trust. A mistake can break your pages.
              To fix it, empty the box and save.
            </Alert>
          ) : null}

          {mustTick ? (
            <label htmlFor="code-acknowledged" className="flex items-start gap-2 text-body-sm">
              <Checkbox
                id="code-acknowledged"
                checked={acknowledged}
                onChange={(event) => setAcknowledged(event.target.checked)}
              />
              I understand this code runs on every page my readers see.
            </label>
          ) : null}
        </>
      ) : hasSavedSwitchedOffCode(saved.data) ? (
        <Alert kind="info">
          Your site has Google Tag Manager or your own code saved from before. It is switched off
          and does not run on your pages. Nothing was deleted.
        </Alert>
      ) : null}

      {save.isError ? <Alert kind="danger">{problemText(save.error)}</Alert> : null}
      {save.isSuccess && !dirty ? (
        <Alert kind="success">Saved. Your pages show the change within a few seconds.</Alert>
      ) : null}
      <div className="flex justify-end">
        <Button type="submit" kind="primary" disabled={!canSave}>
          {save.isPending ? "Saving…" : "Save site code"}
        </Button>
      </div>
    </form>
  );
}
