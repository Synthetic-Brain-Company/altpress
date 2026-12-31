import type { ColourPair, Hex } from "@altpress/theme-kit";

/** The Concrete colours, yellow set (D-150). The numbers come from the design file. A test checks every pair. */
export const PALETTE = {
  background: { light: "#F2F2F0", dark: "#0E0E0E" },
  surface: { light: "#FFFFFF", dark: "#1A1A1A" },
  /** Text and every border and line. */
  text: { light: "#000000", dark: "#F5F5F5" },
  grey: { light: "#3D3D3D", dark: "#C8C8C8" },
  /** Only ever behind black text. */
  yellow: { light: "#FFE14D", dark: "#FFE14D" },
  /** Marks and the keyboard outline. Never body text. */
  red: { light: "#BF261C", dark: "#FF6A5C" },
  /** The text on yellow, and the black button and band. The same in both modes. */
  black: { light: "#000000", dark: "#000000" },
} as const satisfies Record<string, ColourPair>;

export type { Hex };
