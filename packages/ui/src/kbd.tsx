import type { ReactNode } from "react";

/** A key name, such as "A" or "Ctrl K". On a main button, pass `onAccent` so it stays readable. */
export function Kbd({ onAccent, children }: { onAccent?: boolean; children: ReactNode }) {
  return (
    <kbd
      className={`rounded-sm px-1 font-sans text-caption font-medium ${
        onAccent ? "bg-on-accent/20" : "border border-subtle bg-element text-muted"
      }`}
    >
      {children}
    </kbd>
  );
}
