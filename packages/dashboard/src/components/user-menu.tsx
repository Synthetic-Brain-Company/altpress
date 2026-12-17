import * as Menu from "@radix-ui/react-dropdown-menu";
import { Ellipsis, LogOut } from "lucide-react";

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word.charAt(0).toUpperCase())
    .join("");
}

export function UserMenu({ name, onSignOut }: { name: string; onSignOut: () => void }) {
  return (
    <Menu.Root>
      <Menu.Trigger className="flex h-9 w-full items-center gap-2 rounded-md px-2 text-[13px] hover:bg-hover">
        <span
          aria-hidden="true"
          className="inline-flex size-5 items-center justify-center rounded-full bg-selected text-[10px] font-semibold text-accent-ink"
        >
          {initials(name)}
        </span>
        <span className="flex-1 truncate text-left">{name}</span>
        <Ellipsis size={16} aria-hidden className="text-muted" />
        <span className="sr-only">Open account menu</span>
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content
          side="top"
          align="start"
          sideOffset={4}
          className="z-50 min-w-48 rounded-lg border border-subtle bg-raised p-1 shadow-2"
        >
          <Menu.Item
            onSelect={onSignOut}
            className="flex h-8 cursor-default items-center gap-2 rounded-md px-2 text-[13px] outline-none data-[highlighted]:bg-hover"
          >
            <LogOut size={16} strokeWidth={1.5} aria-hidden />
            Sign out
          </Menu.Item>
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}
