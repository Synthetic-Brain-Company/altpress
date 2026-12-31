import type { AccentName, ColourPair, Hex } from "@altpress/theme-kit";

/** The Margin colours (D-149). The numbers come from the design file. A test checks every pair. */
export const PALETTE = {
  background: { light: "#FFFFFF", dark: "#121214" },
  surface: { light: "#FAFAFB", dark: "#18181B" },
  text: { light: "#16161A", dark: "#EDEDEF" },
  grey: { light: "#66666E", dark: "#9C9CA4" },
  line: { light: "#E6E6EA", dark: "#2A2A2F" },
  /** The border of an input field. Darker than a line, so a field can be found (3 to 1 or more). */
  field: { light: "#8A8A94", dark: "#6B6B75" },
} as const satisfies Record<string, ColourPair>;

export interface Accent {
  /** Links and the button. */
  colour: ColourPair;
  /** Button text on the accent. */
  onColour: ColourPair;
}

/**
 * What each accent on the Site design screen looks like in Margin. "indigo" is the default and is
 * the blue of the design file. The others are the colours of the earlier reader site.
 */
export const ACCENTS: Record<AccentName, Accent> = {
  indigo: {
    colour: { light: "#2B55D9", dark: "#8DA6FF" },
    onColour: { light: "#FFFFFF", dark: "#121214" },
  },
  teal: {
    colour: { light: "#007C77", dark: "#4FD1C9" },
    onColour: { light: "#FFFFFF", dark: "#121214" },
  },
  red: {
    colour: { light: "#A22E2E", dark: "#FF8F86" },
    onColour: { light: "#FFFFFF", dark: "#121214" },
  },
  brown: {
    colour: { light: "#7A4F24", dark: "#D9A874" },
    onColour: { light: "#FFFFFF", dark: "#121214" },
  },
  ink: {
    colour: { light: "#201E1A", dark: "#F0ECE6" },
    onColour: { light: "#FFFFFF", dark: "#121214" },
  },
};

export type { Hex };
