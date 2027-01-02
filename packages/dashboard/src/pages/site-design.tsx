import {
  Alert,
  Button,
  Card,
  CardHeader,
  Field,
  Input,
  SectionHeader,
  Segmented,
  Skeleton,
  Switch,
} from "@altpress/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ImageUp, Monitor, Smartphone } from "lucide-react";
import { type CSSProperties, type FormEvent, type ReactNode, useEffect, useState } from "react";
import { ApiProblem, type SiteDesign, settingsApi } from "../lib/settings-api";
import { ACCENTS, accentColor, designChanged, designDiff, READER_THEMES } from "../lib/site-design";

// The colours and sizes of the small pictures of the reader site. They show what readers see, so
// they do not follow the dashboard theme and they are the same in light and dark. They live here,
// in one place, and nowhere else in this file.
const READER_LOOK = {
  margin: {
    page: "#ffffff",
    ink: "#1b1b1f",
    bar: "#f4f4f6",
    line: "#e6e6ea",
    dot: "#cfcfd6",
    quiet: "#6b6b76",
    soft: "#55555f",
    strong: "#16161a",
    onAccent: "#ffffff",
  },
  concrete: {
    page: "#f2f2f0",
    card: "#ffffff",
    ink: "#000000",
    yellow: "#ffe14d",
    quiet: "#3d3d3d",
  },
  text: { tiny: "9px", small: "10px", note: "11px", body: "12px", name: "13px", lead: "15px" },
} as const;

const M = READER_LOOK.margin;
const C = READER_LOOK.concrete;
const T = READER_LOOK.text;

const size = (fontSize: string, color?: string): CSSProperties => ({
  fontSize,
  ...(color ? { color } : {}),
});

// Made-up posts, so the preview never shows real writing.
const SAMPLE_POSTS = [
  { title: "Bengaluru's water, block by block", when: "Tue 16 Dec", topic: "Cities", minutes: 6 },
  { title: "Who pays for the metro?", when: "Sun 14 Dec", topic: "Cities", minutes: 8 },
  { title: "Why Delhi rents jump every March", when: "Tue 9 Dec", topic: "Cities", minutes: 5 },
  { title: "The UPI fee that never came", when: "Tue 2 Dec", topic: "Money", minutes: 4 },
];

function problemText(error: unknown): string {
  return error instanceof ApiProblem
    ? error.message
    : "Something went wrong. Reload the page and try again.";
}

/** A real radio button, hidden, with a styled label. The keyboard and screen readers get a normal radio. */
function Choice({
  name,
  checked,
  onSelect,
  className,
  label,
  swatch,
  children,
}: {
  name: string;
  checked: boolean;
  onSelect: () => void;
  className: string;
  label?: string;
  swatch?: string;
  children?: ReactNode;
}) {
  return (
    <label className="relative inline-block cursor-pointer">
      <input
        type="radio"
        name={name}
        checked={checked}
        onChange={onSelect}
        aria-label={label}
        className="peer sr-only"
      />
      <span
        style={swatch ? { backgroundColor: swatch } : undefined}
        className={`block peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[var(--focus-ring)] ${className}`}
      >
        {children}
      </span>
    </label>
  );
}

/** A tiny picture of a theme, drawn in the theme's own colours. It is the same in the dark theme, like the preview. */
function ThemeThumb({ id }: { id: SiteDesign["readerTheme"] }) {
  if (id === "concrete") {
    return (
      <span
        aria-hidden
        className="mb-1 block h-10 overflow-hidden rounded-sm border-2 p-1"
        style={{ borderColor: C.ink, backgroundColor: C.page }}
      >
        <span
          className="block h-4 border-2"
          style={{ borderColor: C.ink, backgroundColor: C.card, boxShadow: `2px 2px 0 ${C.ink}` }}
        />
        <span className="mt-1 block h-1.5 w-1/2" style={{ backgroundColor: C.yellow }} />
      </span>
    );
  }
  return (
    <span
      aria-hidden
      className="mb-1 block h-10 overflow-hidden rounded-sm p-1.5"
      style={{ backgroundColor: M.page }}
    >
      <span className="block h-1.5 w-3/4 rounded-sm" style={{ backgroundColor: M.strong }} />
      <span className="mt-1 block h-1 w-full rounded-sm" style={{ backgroundColor: M.line }} />
      <span className="mt-1 block h-1 w-2/3 rounded-sm" style={{ backgroundColor: M.line }} />
    </span>
  );
}

/** The address bar on top of both pictures. */
function BrowserBar({ domain }: { domain: string }) {
  return (
    <div
      className="flex items-center gap-1 border-b px-3 py-1.5"
      style={{ backgroundColor: M.bar, borderColor: M.line }}
    >
      {[0, 1, 2].map((dot) => (
        <span key={dot} className="size-1.5 rounded-full" style={{ backgroundColor: M.dot }} />
      ))}
      <span className="flex-1 text-center" style={size(T.small, M.quiet)}>
        {domain || "your-site.com"}
      </span>
    </div>
  );
}

/** A small drawing of Concrete: heavy type, hard borders, black and yellow. Always light, like the other preview. */
function ConcretePreview({
  design,
  siteName,
  domain,
  phone,
}: {
  design: SiteDesign;
  siteName: string;
  domain: string;
  phone: boolean;
}) {
  const hard = `2px solid ${C.ink}`;
  const thick = `3px solid ${C.ink}`;
  return (
    <figure
      aria-label="Preview of your public site"
      className={`mx-auto overflow-hidden rounded-lg border border-subtle shadow-1 ${
        phone ? "w-[260px]" : "w-full"
      }`}
      style={{ backgroundColor: C.page, color: C.ink }}
    >
      <BrowserBar domain={domain} />
      <div className="flex items-center justify-between px-4 py-2" style={{ borderBottom: thick }}>
        <p className="font-black" style={size(T.name)}>
          {siteName}
        </p>
        {design.showSignup ? (
          <span
            className="px-1.5 font-bold"
            style={{ ...size(T.tiny), border: hard, backgroundColor: C.yellow }}
          >
            Subscribe
          </span>
        ) : null}
      </div>
      <div className="px-4 py-3">
        <div
          className="p-2.5"
          style={{ border: thick, backgroundColor: C.card, boxShadow: `4px 4px 0 ${C.ink}` }}
        >
          <span
            className="px-1 font-bold"
            style={{ ...size(T.tiny), border: hard, backgroundColor: C.yellow }}
          >
            01
          </span>
          <p className="mt-1.5 leading-[1.05] font-black" style={size(T.lead)}>
            {SAMPLE_POSTS[0]?.title}
          </p>
          <p className="mt-1" style={size(T.tiny, C.quiet)}>
            {SAMPLE_POSTS[0]?.topic} · {SAMPLE_POSTS[0]?.when}
          </p>
        </div>
        <ul className="mt-3" style={{ borderTop: thick }}>
          {SAMPLE_POSTS.slice(1).map((post, at) => (
            <li
              key={post.title}
              className="flex items-baseline gap-2 py-1.5"
              style={{ borderBottom: thick }}
            >
              <span style={size(T.tiny, C.quiet)}>{String(at + 2).padStart(2, "0")}</span>
              <span className="flex-1 font-black underline" style={size(T.note)}>
                {post.title}
              </span>
            </li>
          ))}
        </ul>
        {design.showSignup ? (
          <div className="mt-3 p-2.5" style={{ border: thick, backgroundColor: C.yellow }}>
            <p className="font-black" style={size(T.body)}>
              Get {siteName} every Tuesday
            </p>
            <div className="mt-1.5 flex">
              <span
                className="h-5 flex-1 px-1.5 leading-4"
                style={{ ...size(T.tiny, C.quiet), border: hard, backgroundColor: C.card }}
              >
                you@example.com
              </span>
              <span
                className="h-5 px-1.5 leading-5 font-bold"
                style={{ ...size(T.tiny, C.yellow), backgroundColor: C.ink }}
              >
                Subscribe
              </span>
            </div>
          </div>
        ) : null}
      </div>
    </figure>
  );
}

/** The public site as readers will see it. It stays light in the dark theme, like the email preview. */
function Preview({
  design,
  siteName,
  domain,
  phone,
}: {
  design: SiteDesign;
  siteName: string;
  domain: string;
  phone: boolean;
}) {
  const accent = accentColor(design.accent);
  const heading = design.headings === "serif" ? "font-serif" : "font-sans";
  if (design.readerTheme === "concrete") {
    return <ConcretePreview design={design} siteName={siteName} domain={domain} phone={phone} />;
  }

  return (
    <figure
      aria-label="Preview of your public site"
      className={`mx-auto overflow-hidden rounded-lg border border-subtle shadow-1 ${
        phone ? "w-[260px]" : "w-full"
      }`}
      style={{ backgroundColor: M.page, color: M.ink }}
    >
      <BrowserBar domain={domain} />
      <div className="px-5 py-4">
        <div className={`flex ${phone ? "flex-col" : "items-start justify-between"} gap-1`}>
          <div>
            <p className={`${heading} text-body font-semibold`}>{siteName}</p>
            {design.tagline ? <p style={size(T.note, M.quiet)}>{design.tagline}</p> : null}
          </div>
          {design.showTopics ? (
            <p className="flex gap-3" style={size(T.small, M.quiet)}>
              <span>Money</span>
              <span>Cities</span>
              <span>About</span>
            </p>
          ) : null}
        </div>

        {design.showSignup ? (
          <div className="mt-3 rounded-md p-3" style={{ backgroundColor: `${accent}1a` }}>
            <p className={`${heading} font-semibold`} style={size(T.note)}>
              Get {siteName} every Tuesday
            </p>
            <p style={size(T.small, M.soft)}>Free, and you can leave at any time.</p>
            <div className="mt-2 flex gap-1.5">
              <span
                className="h-6 flex-1 rounded-sm border px-1.5 leading-6"
                style={{
                  ...size(T.small, M.quiet),
                  borderColor: M.dot,
                  backgroundColor: M.page,
                }}
              >
                you@example.com
              </span>
              <span
                className="h-6 rounded-sm px-2 leading-6 font-medium"
                style={{ ...size(T.small, M.onAccent), backgroundColor: accent }}
              >
                Subscribe
              </span>
            </div>
          </div>
        ) : null}

        <ul className="mt-3">
          {SAMPLE_POSTS.map((post) => (
            <li key={post.title} className="py-2">
              <p className={`${heading} font-semibold`} style={size(T.body)}>
                {post.title}
              </p>
              <p style={size(T.small, M.quiet)}>
                {post.when}
                {design.showTopics ? ` · ${post.topic}` : ""}
                {design.showReadingTime ? ` · ${post.minutes} min read` : ""}
              </p>
            </li>
          ))}
        </ul>
      </div>
    </figure>
  );
}

/** Settings > Site design. The preview changes as the controls change. */
export function SiteDesignPage({ siteName, domain }: { siteName: string; domain: string }) {
  const client = useQueryClient();
  const saved = useQuery({ queryKey: ["settings", "design"], queryFn: settingsApi.design });
  const [form, setForm] = useState<SiteDesign | null>(null);
  const [phone, setPhone] = useState(false);

  // Start the form from the saved design, and again after each save.
  useEffect(() => {
    if (saved.data) setForm(saved.data);
  }, [saved.data]);

  const save = useMutation({
    mutationFn: (change: Partial<SiteDesign>) => settingsApi.saveDesign(change),
    onSuccess: (design) => client.setQueryData(["settings", "design"], design),
  });

  if (saved.isPending || (saved.isSuccess && !form)) {
    return (
      <>
        <p className="sr-only">Loading the design…</p>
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

  const design = form;
  const dirty = designChanged(saved.data, design);
  const set = <K extends keyof SiteDesign>(key: K, value: SiteDesign[K]) =>
    setForm({ ...design, [key]: value });

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!dirty || save.isPending || !saved.data) return;
    save.mutate(designDiff(saved.data, design));
  }

  const checks: { key: "showSignup" | "showTopics" | "showReadingTime"; label: string }[] = [
    { key: "showSignup", label: "Sign-up box at the top" },
    { key: "showTopics", label: "Topics menu" },
    { key: "showReadingTime", label: "Reading time" },
  ];

  return (
    <form onSubmit={submit} className="flex flex-col gap-6">
      <SectionHeader
        title="Site design"
        description="Changes show in the preview below."
        actions={
          <Segmented
            label="Preview size"
            value={phone ? "phone" : "desktop"}
            options={[
              { id: "desktop", label: "Desktop" },
              { id: "phone", label: "Phone" },
            ]}
            onChange={(value) => setPhone(value === "phone")}
          />
        }
      />

      <Card>
        <CardHeader title="Look" />
        <div className="flex flex-col gap-5">
          <fieldset>
            <legend className="mb-2 text-body-sm font-medium">Theme</legend>
            <div className="grid grid-cols-2 gap-2">
              {READER_THEMES.map((theme) => (
                <Choice
                  key={theme.id}
                  name="Theme"
                  checked={design.readerTheme === theme.id}
                  onSelect={() => set("readerTheme", theme.id)}
                  className={`w-full rounded-md border bg-raised p-2 text-left text-body-sm ${
                    design.readerTheme === theme.id
                      ? "border-accent ring-1 ring-accent"
                      : "border-control"
                  }`}
                >
                  <ThemeThumb id={theme.id} />
                  <span className="block font-medium">{theme.label}</span>
                  <span className="block text-caption text-muted">{theme.about}</span>
                </Choice>
              ))}
            </div>
            {design.readerTheme === "concrete" ? (
              <p className="mt-2 text-caption text-muted">
                Concrete is black and yellow with its own fonts, so the accent colour and the
                headings choice below do not change it.
              </p>
            ) : null}
          </fieldset>

          <fieldset>
            <legend className="mb-2 text-body-sm font-medium">Accent colour</legend>
            <div className="flex gap-2">
              {ACCENTS.map((accent) => (
                <Choice
                  key={accent.id}
                  name="Accent colour"
                  label={accent.label}
                  swatch={accent.color}
                  checked={design.accent === accent.id}
                  onSelect={() => set("accent", accent.id)}
                  className={`size-6 rounded-full ${
                    design.accent === accent.id
                      ? "ring-2 ring-offset-2 ring-offset-raised ring-ink"
                      : ""
                  }`}
                />
              ))}
            </div>
          </fieldset>

          <fieldset>
            <legend className="mb-2 text-body-sm font-medium">Headings</legend>
            <Segmented
              label="Headings"
              value={design.headings}
              options={[
                { id: "serif", label: "Serif" },
                { id: "sans", label: "Sans" },
              ]}
              onChange={(value) => set("headings", value as SiteDesign["headings"])}
            />
          </fieldset>
        </div>
      </Card>

      <Card>
        <CardHeader title="Words and logo" />
        <div className="flex flex-col gap-4">
          <Field label="Tagline" htmlFor="tagline">
            <Input
              id="tagline"
              value={design.tagline}
              maxLength={140}
              onChange={(event) => set("tagline", event.target.value)}
            />
          </Field>
          <div>
            <span className="mb-1 block text-body-sm font-medium">Logo</span>
            <Button disabled title="Logo upload comes with images">
              <ImageUp size={14} aria-hidden />
              Upload a logo
            </Button>
          </div>
        </div>
      </Card>

      <Card>
        <CardHeader title="Show on home page" />
        <ul className="flex flex-col gap-3">
          {checks.map((item) => (
            <li key={item.key} className="flex items-center justify-between gap-3">
              <span className="text-body">{item.label}</span>
              <Switch
                label={item.label}
                checked={design[item.key]}
                onChange={(checked) => set(item.key, checked)}
              />
            </li>
          ))}
        </ul>
      </Card>

      <Card>
        <CardHeader title="Preview" />
        <p className="mb-3 flex items-center gap-1 text-caption text-muted">
          {phone ? <Smartphone size={12} aria-hidden /> : <Monitor size={12} aria-hidden />}
          Preview, always in the light theme
        </p>
        <Preview design={design} siteName={siteName} domain={domain} phone={phone} />
      </Card>

      {save.isError ? <Alert kind="danger">{problemText(save.error)}</Alert> : null}
      {save.isSuccess && !dirty ? <Alert kind="success">Saved.</Alert> : null}
      <div className="flex justify-end">
        <Button type="submit" kind="primary" disabled={!dirty || save.isPending}>
          {save.isPending ? "Saving…" : "Save changes"}
        </Button>
      </div>
    </form>
  );
}
