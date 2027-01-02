import { Link } from "@tanstack/react-router";
import {
  ArrowUpDown,
  ChartColumn,
  ChevronsUpDown,
  CircleHelp,
  FileText,
  House,
  Image,
  Inbox,
  Mail,
  Moon,
  Settings,
  Sparkles,
  Sun,
  Users,
} from "lucide-react";
import type { ComponentType } from "react";
import { Logo } from "./logo";
import { UserMenu } from "./user-menu";

type Path =
  | "/"
  | "/posts"
  | "/media"
  | "/newsletter"
  | "/subscribers"
  | "/analytics"
  | "/agents"
  | "/approvals"
  | "/data"
  | "/settings";

interface NavItem {
  to: Path;
  label: string;
  icon: ComponentType<{ size?: number; strokeWidth?: number; "aria-hidden"?: boolean }>;
}

const GROUPS: { label?: string; items: NavItem[] }[] = [
  { items: [{ to: "/", label: "Home", icon: House }] },
  {
    label: "Write",
    items: [
      { to: "/posts", label: "Posts", icon: FileText },
      { to: "/media", label: "Media", icon: Image },
      { to: "/newsletter", label: "Newsletter", icon: Mail },
    ],
  },
  {
    label: "Readers",
    items: [
      { to: "/subscribers", label: "Subscribers", icon: Users },
      { to: "/analytics", label: "Analytics", icon: ChartColumn },
    ],
  },
  {
    label: "Agents",
    items: [
      { to: "/agents", label: "Agents", icon: Sparkles },
      { to: "/approvals", label: "Approvals", icon: Inbox },
    ],
  },
  {
    label: "Your data",
    items: [
      { to: "/data", label: "Import and export", icon: ArrowUpDown },
      { to: "/settings", label: "Settings", icon: Settings },
    ],
  },
];

export interface SidebarProps {
  /** How many requests wait for a person. Zero shows no badge. */
  approvalsWaiting?: number;
  siteName: string;
  domain: string;
  userName: string;
  resolvedTheme: "light" | "dark";
  onToggleTheme: () => void;
  onSignOut: () => void;
  /** `side` is the column on a wide screen and is hidden below 1024 px. `sheet` fills the phone menu. */
  variant?: "side" | "sheet";
  /** Called when a link is chosen, so the phone menu can close. */
  onNavigate?: () => void;
}

export function Sidebar(props: SidebarProps) {
  const dark = props.resolvedTheme === "dark";
  const box =
    props.variant === "sheet"
      ? "flex h-full w-full flex-col px-2 pb-3"
      : "hidden h-full w-60 shrink-0 flex-col border-r border-subtle bg-sidebar px-2 py-3 lg:flex";
  return (
    <aside className={box}>
      <div className="flex items-center gap-2 rounded-md px-2 py-1.5">
        <Logo name={props.siteName} size={24} />
        <span className="min-w-0 flex-1 leading-4">
          <span className="block truncate text-body-sm font-semibold">{props.siteName}</span>
          <span className="block truncate text-caption text-muted">{props.domain}</span>
        </span>
        <ChevronsUpDown size={14} aria-hidden className="text-muted" />
      </div>

      <nav aria-label="Main" className="-mx-2 mt-3 flex-1 overflow-y-auto px-2">
        {GROUPS.map((group) => (
          <div key={group.label ?? "top"} className="mb-1">
            {group.label ? (
              <p className="px-2 pt-3 pb-1 text-caption font-medium text-muted">{group.label}</p>
            ) : null}
            <ul>
              {group.items.map((item) => (
                <li key={item.to}>
                  <Link
                    to={item.to}
                    onClick={props.onNavigate}
                    activeOptions={{ exact: item.to === "/" }}
                    className="relative flex h-8 items-center gap-2 rounded-md px-2 text-body-sm text-muted hover:bg-hover hover:text-ink data-[status=active]:bg-selected data-[status=active]:font-medium data-[status=active]:text-accent-ink"
                  >
                    {({ isActive }) => (
                      <>
                        {isActive ? (
                          <span
                            aria-hidden="true"
                            className="absolute top-1 bottom-1 -left-2 w-0.5 rounded-full bg-accent"
                          />
                        ) : null}
                        <item.icon size={20} strokeWidth={1.5} aria-hidden />
                        <span className="flex-1">{item.label}</span>
                        {item.to === "/approvals" && props.approvalsWaiting ? (
                          <span className="min-w-5 rounded-full bg-agent-solid px-1.5 text-center text-caption font-medium text-on-agent">
                            {props.approvalsWaiting}
                            <span className="sr-only"> waiting</span>
                          </span>
                        ) : null}
                      </>
                    )}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>

      <div className="border-t border-subtle pt-2">
        <Link
          to="/help"
          onClick={props.onNavigate}
          className="flex h-8 items-center gap-2 rounded-md px-2 text-body-sm text-muted hover:bg-hover hover:text-ink"
        >
          <CircleHelp size={20} strokeWidth={1.5} aria-hidden />
          Help and docs
        </Link>
        <button
          type="button"
          onClick={props.onToggleTheme}
          className="flex h-8 w-full items-center gap-2 rounded-md px-2 text-body-sm text-muted hover:bg-hover hover:text-ink"
        >
          {dark ? (
            <Sun size={20} strokeWidth={1.5} aria-hidden />
          ) : (
            <Moon size={20} strokeWidth={1.5} aria-hidden />
          )}
          {dark ? "Light theme" : "Dark theme"}
        </button>
        <UserMenu name={props.userName} onSignOut={props.onSignOut} />
      </div>
    </aside>
  );
}
