import { X } from "lucide-react";
import { type KeyboardEvent, type ReactNode, useEffect, useRef } from "react";

export type PanelTab = "post" | "research" | "seo";

const TABS: { id: PanelTab; label: string }[] = [
  { id: "post", label: "Post" },
  { id: "research", label: "Research" },
  { id: "seo", label: "SEO" },
];

/**
 * The editor's side panel (docs/SCREENS.md, screen 7): three tabs, Post, Research and SEO. On a
 * wide screen it sits beside the text, so the writer can keep typing while it is open. On a phone
 * it fills the screen under the top bar. It stays mounted while closed, so what its tabs hold is kept.
 */
export function EditorPanel({
  open,
  tab,
  onTab,
  onClose,
  stats,
  children,
}: {
  open: boolean;
  tab: PanelTab;
  onTab: (tab: PanelTab) => void;
  onClose: () => void;
  /** "420 words · 2 min read", shown on the Post tab. */
  stats: string;
  children: ReactNode;
}) {
  const tabButtons = useRef<Record<PanelTab, HTMLButtonElement | null>>({
    post: null,
    research: null,
    seo: null,
  });
  const wasOpen = useRef(false);

  // The focus goes to the chosen tab when the panel opens.
  useEffect(() => {
    if (open && !wasOpen.current) tabButtons.current[tab]?.focus();
    wasOpen.current = open;
  }, [open, tab]);

  function move(event: KeyboardEvent<HTMLButtonElement>, from: number) {
    const last = TABS.length - 1;
    const to =
      event.key === "ArrowRight"
        ? from === last
          ? 0
          : from + 1
        : event.key === "ArrowLeft"
          ? from === 0
            ? last
            : from - 1
          : event.key === "Home"
            ? 0
            : event.key === "End"
              ? last
              : null;
    if (to === null) return;
    event.preventDefault();
    const next = TABS[to];
    if (!next) return;
    onTab(next.id);
    tabButtons.current[next.id]?.focus();
  }

  return (
    <aside
      aria-label="Post panel"
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
          onClose();
        }
      }}
      className={`${open ? "flex" : "hidden"} fixed inset-x-0 top-[52px] bottom-0 z-30 flex-col overflow-y-auto border-l border-subtle bg-raised lg:sticky lg:inset-auto lg:top-0 lg:z-auto lg:h-[calc(100vh-52px)] lg:w-[22rem] lg:shrink-0 lg:self-start`}
    >
      <div className="flex items-center gap-2 border-b border-subtle px-3 py-2">
        <div role="tablist" aria-label="Panel sections" className="flex flex-1 gap-1">
          {TABS.map((item, index) => (
            <button
              key={item.id}
              ref={(node) => {
                tabButtons.current[item.id] = node;
              }}
              id={`panel-tab-${item.id}`}
              type="button"
              role="tab"
              aria-selected={tab === item.id}
              aria-controls="panel-body"
              tabIndex={tab === item.id ? 0 : -1}
              onClick={() => onTab(item.id)}
              onKeyDown={(event) => move(event, index)}
              className={`h-8 rounded-md px-3 text-[13px] font-medium ${
                tab === item.id
                  ? "bg-selected text-accent-ink"
                  : "text-muted hover:bg-hover hover:text-ink"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          aria-label="Close panel"
          onClick={onClose}
          className="flex size-8 items-center justify-center rounded-md text-muted hover:bg-hover hover:text-ink"
        >
          <X size={16} aria-hidden />
        </button>
      </div>
      <div id="panel-body" role="tabpanel" aria-labelledby={`panel-tab-${tab}`}>
        {tab === "post" ? <p className="px-5 pt-4 text-[13px] text-muted">{stats}</p> : null}
        {children}
      </div>
    </aside>
  );
}
