export interface WizardStep {
  title: string;
  /** One sentence on why the step matters. */
  why: string;
}

export const WIZARD_STEPS: readonly WizardStep[] = [
  {
    title: "Name your publication",
    why: "The name shows on your site, in the side menu and in sign-in emails.",
  },
  { title: "Connect your domain", why: "Your own address makes the site look like yours." },
  {
    title: "Connect Resend for email",
    why: "Resend sends your newsletter and sign-in emails. You own the account, so your list never sits with us.",
  },
  { title: "Bring your old posts", why: "Readers keep their links and you keep your archive." },
  {
    title: "Meet your agents",
    why: "Agents can draft for you. A person always decides what goes out. Both agents start switched off, and you turn them on from the Agents page. To let the Research agent search the web, add your Exa key later on the Agents page.",
  },
];

export type StepState = "done" | "skipped" | "current" | "todo";

/** The state of each step in the list on the left. A step is done only if the person moved past it by saving. */
export function stepStates(current: number, skipped: ReadonlySet<number>): StepState[] {
  return WIZARD_STEPS.map((_, index) => {
    if (index === current) return "current";
    if (index > current) return "todo";
    return skipped.has(index) ? "skipped" : "done";
  });
}

/** The fill of the progress bar, as a percent. Step 3 of 5 is 60. */
export function progressPercent(current: number): number {
  return Math.round(((current + 1) / WIZARD_STEPS.length) * 100);
}
