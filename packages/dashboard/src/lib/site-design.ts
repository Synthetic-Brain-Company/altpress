import type { SiteDesign } from "./settings-api";

export const READER_THEMES: { id: SiteDesign["readerTheme"]; label: string; about: string }[] = [
  { id: "margin", label: "Margin", about: "Quiet and simple. The writing comes first." },
  { id: "concrete", label: "Concrete", about: "Bold type, hard borders, black and yellow." },
];

export const ACCENTS: { id: SiteDesign["accent"]; label: string; color: string }[] = [
  { id: "indigo", label: "Indigo", color: "#3f37bd" },
  { id: "teal", label: "Teal", color: "#0f766e" },
  { id: "red", label: "Red", color: "#b4412f" },
  { id: "brown", label: "Brown", color: "#8a5a12" },
  { id: "ink", label: "Ink", color: "#1f1f1f" },
];

export function accentColor(accent: SiteDesign["accent"]): string {
  return ACCENTS.find((item) => item.id === accent)?.color ?? "#3f37bd";
}

/** True when the form differs from what is saved, so Save changes knows when to turn on. */
export function designChanged(saved: SiteDesign, form: SiteDesign): boolean {
  return (Object.keys(saved) as (keyof SiteDesign)[]).some((key) => saved[key] !== form[key]);
}

/** Only the fields that changed, so a save never overwrites what someone else just changed. */
export function designDiff(saved: SiteDesign, form: SiteDesign): Partial<SiteDesign> {
  const diff: Partial<SiteDesign> = {};
  for (const key of Object.keys(saved) as (keyof SiteDesign)[]) {
    if (saved[key] !== form[key]) Object.assign(diff, { [key]: form[key] });
  }
  return diff;
}
