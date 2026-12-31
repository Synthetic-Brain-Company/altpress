import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ImageUp, Monitor, Smartphone } from "lucide-react";
import { type FormEvent, type ReactNode, useEffect, useState } from "react";
import { ApiProblem, type SiteDesign, settingsApi } from "../lib/settings-api";
import { ACCENTS, accentColor, designChanged, designDiff, READER_THEMES } from "../lib/site-design";

const FIELD =
  "h-9 w-full rounded-md border border-control bg-raised px-2 text-base text-ink placeholder:text-placeholder md:text-[13px]";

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

function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { id: T; label: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <fieldset aria-label={label} className="inline-flex rounded-md bg-element p-0.5">
      {options.map((option) => (
        <Choice
          key={option.id}
          name={label}
          checked={value === option.id}
          onSelect={() => onChange(option.id)}
          className={`h-6 rounded-sm px-2.5 text-xs leading-6 font-medium ${
            value === option.id ? "bg-raised text-ink shadow-1" : "text-muted hover:text-ink"
          }`}
        >
          {option.label}
        </Choice>
      ))}
    </fieldset>
  );
}

/** A tiny picture of a theme, drawn in the theme's own colours. It is the same in the dark theme, like the preview. */
function ThemeThumb({ id }: { id: SiteDesign["readerTheme"] }) {
  if (id === "concrete") {
    return (
      <span
        aria-hidden
        className="mb-1 block h-10 overflow-hidden rounded-sm border-2 border-black bg-[#f2f2f0] p-1"
      >
        <span className="block h-4 border-2 border-black bg-white shadow-[2px_2px_0_#000]" />
        <span className="mt-1 block h-1.5 w-1/2 bg-[#ffe14d]" />
      </span>
    );
  }
  return (
    <span aria-hidden className="mb-1 block h-10 overflow-hidden rounded-sm bg-white p-1.5">
      <span className="block h-1.5 w-3/4 rounded-sm bg-[#16161a]" />
      <span className="mt-1 block h-1 w-full rounded-sm bg-[#e6e6ea]" />
      <span className="mt-1 block h-1 w-2/3 rounded-sm bg-[#e6e6ea]" />
    </span>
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
  return (
    <figure
      aria-label="Preview of your public site"
      className={`mx-auto overflow-hidden rounded-lg border border-subtle bg-[#f2f2f0] text-black shadow-1 ${
        phone ? "w-[260px]" : "w-full"
      }`}
    >
      <div className="flex items-center gap-1 border-b border-[#e6e6ea] bg-[#f4f4f6] px-3 py-1.5">
        <span className="size-1.5 rounded-full bg-[#cfcfd6]" />
        <span className="size-1.5 rounded-full bg-[#cfcfd6]" />
        <span className="size-1.5 rounded-full bg-[#cfcfd6]" />
        <span className="flex-1 text-center text-[10px] text-[#6b6b76]">
          {domain || "your-site.com"}
        </span>
      </div>
      <div className="flex items-center justify-between border-b-[3px] border-black px-4 py-2">
        <p className="text-[13px] font-black">{siteName}</p>
        {design.showSignup ? (
          <span className="border-2 border-black bg-[#ffe14d] px-1.5 text-[9px] font-bold">
            Subscribe
          </span>
        ) : null}
      </div>
      <div className="px-4 py-3">
        <div className="border-[3px] border-black bg-white p-2.5 shadow-[4px_4px_0_#000]">
          <span className="border-2 border-black bg-[#ffe14d] px-1 text-[9px] font-bold">01</span>
          <p className="mt-1.5 text-[15px] leading-[1.05] font-black">{SAMPLE_POSTS[0]?.title}</p>
          <p className="mt-1 text-[9px] text-[#3d3d3d]">
            {SAMPLE_POSTS[0]?.topic} · {SAMPLE_POSTS[0]?.when}
          </p>
        </div>
        <ul className="mt-3 border-t-[3px] border-black">
          {SAMPLE_POSTS.slice(1).map((post, at) => (
            <li
              key={post.title}
              className="flex items-baseline gap-2 border-b-[3px] border-black py-1.5"
            >
              <span className="text-[9px] text-[#3d3d3d]">{String(at + 2).padStart(2, "0")}</span>
              <span className="flex-1 text-[11px] font-black underline">{post.title}</span>
            </li>
          ))}
        </ul>
        {design.showSignup ? (
          <div className="mt-3 border-[3px] border-black bg-[#ffe14d] p-2.5">
            <p className="text-[12px] font-black">Get {siteName} every Tuesday</p>
            <div className="mt-1.5 flex">
              <span className="h-5 flex-1 border-2 border-black bg-white px-1.5 text-[9px] leading-4 text-[#3d3d3d]">
                you@example.com
              </span>
              <span className="h-5 bg-black px-1.5 text-[9px] leading-5 font-bold text-[#ffe14d]">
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
      className={`mx-auto overflow-hidden rounded-lg border border-subtle bg-white text-[#1b1b1f] shadow-1 ${
        phone ? "w-[260px]" : "w-full"
      }`}
    >
      <div className="flex items-center gap-1 border-b border-[#e6e6ea] bg-[#f4f4f6] px-3 py-1.5">
        <span className="size-1.5 rounded-full bg-[#cfcfd6]" />
        <span className="size-1.5 rounded-full bg-[#cfcfd6]" />
        <span className="size-1.5 rounded-full bg-[#cfcfd6]" />
        <span className="flex-1 text-center text-[10px] text-[#6b6b76]">
          {domain || "your-site.com"}
        </span>
      </div>
      <div className="px-5 py-4">
        <div className={`flex ${phone ? "flex-col" : "items-start justify-between"} gap-1`}>
          <div>
            <p className={`${heading} text-base font-semibold`}>{siteName}</p>
            {design.tagline ? <p className="text-[11px] text-[#6b6b76]">{design.tagline}</p> : null}
          </div>
          {design.showTopics ? (
            <p className="flex gap-3 text-[10px] text-[#6b6b76]">
              <span>Money</span>
              <span>Cities</span>
              <span>About</span>
            </p>
          ) : null}
        </div>

        {design.showSignup ? (
          <div className="mt-3 rounded-md p-3" style={{ backgroundColor: `${accent}1a` }}>
            <p className={`${heading} text-[11px] font-semibold`}>Get {siteName} every Tuesday</p>
            <p className="text-[10px] text-[#55555f]">Free, and you can leave at any time.</p>
            <div className="mt-2 flex gap-1.5">
              <span className="h-6 flex-1 rounded-sm border border-[#cfcfd6] bg-white px-1.5 text-[10px] leading-6 text-[#6b6b76]">
                you@example.com
              </span>
              <span
                className="h-6 rounded-sm px-2 text-[10px] leading-6 font-medium text-white"
                style={{ backgroundColor: accent }}
              >
                Subscribe
              </span>
            </div>
          </div>
        ) : null}

        <ul className="mt-3">
          {SAMPLE_POSTS.map((post) => (
            <li key={post.title} className="py-2">
              <p className={`${heading} text-[12px] font-semibold`}>{post.title}</p>
              <p className="text-[10px] text-[#6b6b76]">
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
    return <p className="text-[13px] text-muted">Loading the design…</p>;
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
    <form onSubmit={submit}>
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl leading-8 font-semibold tracking-[-0.01em]">Site design</h1>
          <p className="mt-1 text-[13px] text-muted">Changes show on the right.</p>
        </div>
        <Segmented
          label="Preview size"
          value={phone ? "phone" : "desktop"}
          options={[
            { id: "desktop", label: "Desktop" },
            { id: "phone", label: "Phone" },
          ]}
          onChange={(value) => setPhone(value === "phone")}
        />
      </div>

      <div className="mt-4 grid gap-6 lg:grid-cols-[260px_1fr]">
        <div className="space-y-4">
          <fieldset>
            <legend className="mb-1 text-xs font-medium">Theme</legend>
            <div className="grid grid-cols-2 gap-2">
              {READER_THEMES.map((theme) => (
                <Choice
                  key={theme.id}
                  name="Theme"
                  checked={design.readerTheme === theme.id}
                  onSelect={() => set("readerTheme", theme.id)}
                  className={`w-full rounded-md border bg-raised p-1.5 text-left text-xs ${
                    design.readerTheme === theme.id
                      ? "border-accent ring-1 ring-accent"
                      : "border-control"
                  }`}
                >
                  <ThemeThumb id={theme.id} />
                  <span className="block font-medium">{theme.label}</span>
                  <span className="block text-[11px] leading-4 text-muted">{theme.about}</span>
                </Choice>
              ))}
            </div>
            {design.readerTheme === "concrete" ? (
              <p className="mt-1.5 text-[11px] leading-4 text-muted">
                Concrete is black and yellow with its own fonts, so the accent colour and the
                headings choice below do not change it.
              </p>
            ) : null}
          </fieldset>

          <fieldset>
            <legend className="mb-1 text-xs font-medium">Accent colour</legend>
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
            <legend className="mb-1 text-xs font-medium">Headings</legend>
            <Segmented
              label="Headings"
              value={design.headings}
              options={[
                { id: "serif", label: "Serif" },
                { id: "sans", label: "Sans" },
              ]}
              onChange={(value) => set("headings", value)}
            />
          </fieldset>

          <div>
            <label htmlFor="tagline" className="mb-1 block text-xs font-medium">
              Tagline
            </label>
            <input
              id="tagline"
              value={design.tagline}
              maxLength={140}
              onChange={(event) => set("tagline", event.target.value)}
              className={FIELD}
            />
          </div>

          <div>
            <span className="mb-1 block text-xs font-medium">Logo</span>
            <button
              type="button"
              disabled
              title="Logo upload comes with images"
              className="flex h-9 w-full items-center gap-2 rounded-md border border-control bg-raised px-2 text-[13px] text-placeholder"
            >
              <ImageUp size={14} aria-hidden />
              Upload a logo
            </button>
          </div>

          <fieldset>
            <legend className="mb-1 text-xs font-medium">Show on home page</legend>
            {checks.map((item) => (
              <label key={item.key} className="flex h-7 items-center gap-2 text-[13px]">
                <input
                  type="checkbox"
                  checked={design[item.key]}
                  onChange={(event) => set(item.key, event.target.checked)}
                  className="size-4 accent-[var(--accent)]"
                />
                {item.label}
              </label>
            ))}
          </fieldset>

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
              Saved.
            </p>
          ) : null}
          <button
            type="submit"
            disabled={!dirty || save.isPending}
            className="flex h-9 items-center rounded-md bg-accent px-4 text-[13px] font-medium text-on-accent hover:bg-accent-hover disabled:opacity-50"
          >
            {save.isPending ? "Saving…" : "Save changes"}
          </button>
        </div>

        <div className="min-w-0">
          <p className="mb-2 flex items-center gap-1 text-xs text-muted">
            {phone ? <Smartphone size={12} aria-hidden /> : <Monitor size={12} aria-hidden />}
            Preview, always in the light theme
          </p>
          <Preview design={design} siteName={siteName} domain={domain} phone={phone} />
        </div>
      </div>
    </form>
  );
}
