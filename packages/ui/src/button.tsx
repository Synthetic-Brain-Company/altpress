import { LoaderCircle, type LucideIcon } from "lucide-react";
import type { ButtonHTMLAttributes, ReactNode } from "react";
import { cx } from "./cx";

const KINDS = {
  primary: "bg-accent text-on-accent hover:bg-accent-hover",
  secondary: "border border-subtle bg-raised text-ink hover:bg-hover",
  ghost: "text-muted hover:bg-hover hover:text-ink",
  danger: "bg-danger-solid text-on-danger hover:opacity-90",
  agent: "bg-agent-tint text-agent-ink hover:opacity-90",
} as const;

const SIZES = {
  sm: "h-(--control-sm) px-3",
  md: "h-(--control-md) px-4",
  lg: "h-(--control-lg) px-5",
} as const;

export type ButtonKind = keyof typeof KINDS;
export type ButtonSize = keyof typeof SIZES;

const BASE =
  "inline-flex shrink-0 items-center justify-center gap-2 rounded-md text-body font-medium whitespace-nowrap transition-colors disabled:pointer-events-none disabled:opacity-50";

/** The look of a button as a class string, for a link that must look like one. */
export const buttonClass = ({
  kind = "secondary",
  size = "md",
}: {
  kind?: ButtonKind;
  size?: ButtonSize;
}): string => cx(BASE, KINDS[kind], SIZES[size]);

type ButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "className"> & {
  kind?: ButtonKind;
  size?: ButtonSize;
  icon?: LucideIcon;
  /** Shows a spinner in place of the icon and turns the button off. The width stays the same. */
  busy?: boolean;
  /** Fills the width of its box, for a button in a narrow card. */
  block?: boolean;
  children: ReactNode;
};

/** The one button. No screen writes its own button style. */
export function Button({
  kind = "secondary",
  size = "md",
  icon: Icon,
  busy,
  block,
  type = "button",
  disabled,
  children,
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || busy}
      aria-busy={busy ? true : undefined}
      className={cx(buttonClass({ kind, size }), block && "w-full")}
      {...rest}
    >
      {busy ? (
        <LoaderCircle size={16} aria-hidden className="animate-spin" />
      ) : Icon ? (
        <Icon size={16} aria-hidden />
      ) : null}
      {children}
    </button>
  );
}

/** A square ghost button with an icon. It always has a spoken name and a tooltip. */
export function IconButton({
  label,
  icon: Icon,
  size = "sm",
  type = "button",
  pressed,
  ...rest
}: Omit<ButtonHTMLAttributes<HTMLButtonElement>, "className" | "children" | "aria-label"> & {
  label: string;
  icon: LucideIcon | ((props: { size?: number }) => ReactNode);
  size?: "sm" | "md";
  /** For a tool that is on or off, such as Bold. Adds `aria-pressed` and a fill when on. */
  pressed?: boolean;
}) {
  return (
    <button
      type={type}
      aria-label={label}
      aria-pressed={pressed}
      title={label}
      className={cx(
        "inline-flex items-center justify-center rounded-md transition-colors hover:bg-hover disabled:pointer-events-none disabled:opacity-50",
        pressed ? "bg-selected text-accent-ink" : "text-muted hover:text-ink",
        size === "sm"
          ? "size-(--control-sm) h-(--control-sm)"
          : "size-(--control-md) h-(--control-md)",
      )}
      {...rest}
    >
      <Icon size={16} aria-hidden />
    </button>
  );
}
