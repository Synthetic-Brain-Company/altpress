import { Link } from "@tanstack/react-router";
import { Ellipsis, FileText, House, Inbox, Users } from "lucide-react";
import type { ComponentType, RefObject } from "react";

const TAB =
  "relative flex h-14 flex-1 flex-col items-center justify-center gap-0.5 text-xs text-muted hover:text-ink data-[status=active]:font-medium data-[status=active]:text-accent-ink";

interface Tab {
  to: "/" | "/posts" | "/approvals" | "/subscribers";
  label: string;
  icon: ComponentType<{ size?: number; strokeWidth?: number; "aria-hidden"?: boolean }>;
}

const TABS: Tab[] = [
  { to: "/", label: "Home", icon: House },
  { to: "/posts", label: "Posts", icon: FileText },
  { to: "/approvals", label: "Approvals", icon: Inbox },
  { to: "/subscribers", label: "Readers", icon: Users },
];

/**
 * The bar at the bottom of a phone (docs/SCREENS.md, screen 25, D-169). It replaces the side menu
 * below 1024 px and leads to the four places a writer checks most. "More" opens the rest.
 */
export function BottomBar({
  approvalsWaiting,
  moreRef,
  onOpenMore,
}: {
  /** How many requests wait for a person. Zero shows no badge. */
  approvalsWaiting?: number;
  moreRef: RefObject<HTMLButtonElement | null>;
  onOpenMore: () => void;
}) {
  return (
    <nav
      aria-label="Phone menu"
      className="flex shrink-0 border-t border-subtle bg-sidebar pb-[env(safe-area-inset-bottom)] lg:hidden"
    >
      {TABS.map((tab) => (
        <Link
          key={tab.to}
          to={tab.to}
          activeOptions={{ exact: tab.to === "/" }}
          className={TAB}
          data-tab={tab.label}
        >
          <span className="relative">
            <tab.icon size={20} strokeWidth={1.5} aria-hidden />
            {tab.to === "/approvals" && approvalsWaiting ? (
              <span className="absolute -top-1.5 -right-3 min-w-4 rounded-full bg-agent-solid px-1 text-center text-[10px] leading-4 font-medium text-on-agent">
                {approvalsWaiting}
                <span className="sr-only"> waiting</span>
              </span>
            ) : null}
          </span>
          {tab.label}
        </Link>
      ))}
      <button ref={moreRef} type="button" onClick={onOpenMore} className={TAB}>
        <Ellipsis size={20} strokeWidth={1.5} aria-hidden />
        More
      </button>
    </nav>
  );
}
