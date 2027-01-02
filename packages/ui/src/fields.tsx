import { CircleAlert, Search } from "lucide-react";
import type {
  InputHTMLAttributes,
  ReactNode,
  Ref,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
} from "react";
import { cx } from "./cx";

const CONTROL =
  "w-full rounded-md border border-control bg-raised px-3 text-body text-ink placeholder:text-placeholder max-md:text-body-lg not-enabled:opacity-50";

/** A label above a control, then help text or an error. Point `htmlFor` at the control's id. */
export function Field({
  label,
  htmlFor,
  help,
  error,
  children,
}: {
  label: string;
  htmlFor?: string;
  help?: string;
  error?: string;
  children: ReactNode;
}) {
  return (
    <div>
      <label htmlFor={htmlFor} className="mb-2 block text-body-sm font-medium">
        {label}
      </label>
      {children}
      {help && !error ? <p className="mt-1.5 text-body-sm text-muted">{help}</p> : null}
      {error ? (
        <p role="alert" className="mt-1.5 flex items-center gap-1.5 text-body-sm text-danger-ink">
          <CircleAlert size={14} aria-hidden />
          {error}
        </p>
      ) : null}
    </div>
  );
}

export const Input = (
  props: Omit<InputHTMLAttributes<HTMLInputElement>, "className"> & { ref?: Ref<HTMLInputElement> },
) => <input className={cx(CONTROL, "h-(--control-md)")} {...props} />;

/** A search box with a magnifying glass inside. Give it an `aria-label`. */
export const SearchInput = (
  props: Omit<InputHTMLAttributes<HTMLInputElement>, "className" | "type">,
) => (
  <div className="relative w-full max-w-xs">
    <Search size={14} aria-hidden className="absolute top-1/2 left-3 -translate-y-1/2 text-muted" />
    <input type="search" className={cx(CONTROL, "h-(--control-md) pl-9")} {...props} />
  </div>
);

export const Select = (props: Omit<SelectHTMLAttributes<HTMLSelectElement>, "className">) => (
  <select className={cx(CONTROL, "h-(--control-md)")} {...props} />
);

export const Textarea = (props: Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, "className">) => (
  <textarea className={cx(CONTROL, "min-h-24 py-2")} {...props} />
);

/** An on and off setting. It saves at once, so it has no Save button. */
export function Switch({
  checked,
  onChange,
  label,
  disabled,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cx(
        "relative inline-flex h-6 w-10 shrink-0 items-center rounded-full border transition-colors disabled:opacity-50",
        checked ? "border-accent bg-accent" : "border-control bg-element",
      )}
    >
      <span
        aria-hidden
        className={cx(
          "size-4 rounded-full bg-raised shadow-1 transition-transform",
          checked ? "translate-x-5" : "translate-x-1",
        )}
      />
    </button>
  );
}

/** For picking items in a list, or agreeing to one thing. */
export const Checkbox = (
  props: Omit<InputHTMLAttributes<HTMLInputElement>, "className" | "type">,
) => <input type="checkbox" className="size-4 rounded-sm accent-accent" {...props} />;
