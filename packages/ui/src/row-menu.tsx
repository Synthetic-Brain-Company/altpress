import * as Menu from "@radix-ui/react-dropdown-menu";
import { Ellipsis } from "lucide-react";
import type { ReactNode } from "react";

const ITEM =
  "flex h-(--menu-item-height) cursor-default items-center gap-2 rounded-md px-2 text-body-sm outline-none data-[highlighted]:bg-hover";

/** The small "..." menu at the end of a table row. `label` names the row for screen readers. */
export function RowMenu({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Menu.Root>
      <Menu.Trigger
        aria-label={label}
        className="inline-flex size-(--control-sm) items-center justify-center rounded-md border border-transparent text-muted hover:bg-hover hover:text-ink focus-visible:border-control data-[state=open]:bg-hover"
      >
        <Ellipsis size={16} aria-hidden />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content
          align="end"
          sideOffset={4}
          className="z-(--z-dropdown) min-w-44 rounded-lg border border-subtle bg-raised p-1 shadow-2"
        >
          {children}
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}

/** One line of a row menu. Use `asChild` to make it a link. */
export function RowMenuItem({
  children,
  onSelect,
  asChild,
  danger,
}: {
  children: ReactNode;
  onSelect?: () => void;
  asChild?: boolean;
  danger?: boolean;
}) {
  return (
    <Menu.Item
      asChild={asChild}
      onSelect={onSelect}
      className={`${ITEM} ${danger ? "text-danger-ink" : ""}`}
    >
      {children}
    </Menu.Item>
  );
}

export const RowMenuSeparator = () => <Menu.Separator className="my-1 h-px bg-subtle" />;
