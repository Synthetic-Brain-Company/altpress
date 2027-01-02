import { Drawer, Tabs } from "@altpress/ui";
import { type ReactNode, useEffect, useRef } from "react";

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
  const wasOpen = useRef(false);

  // The focus goes to the chosen tab when the panel opens.
  useEffect(() => {
    if (open && !wasOpen.current) {
      document.getElementById(`panel-tab-${tab}`)?.focus();
    }
    wasOpen.current = open;
  }, [open, tab]);

  return (
    <Drawer
      pinned
      open={open}
      title="Post panel"
      onClose={onClose}
      closeLabel="Close panel"
      header={
        <Tabs
          label="Panel sections"
          tabs={TABS}
          value={tab}
          onChange={(id) => onTab(id as PanelTab)}
          idPrefix="panel-tab"
          controls="panel-body"
        />
      }
    >
      <div id="panel-body" role="tabpanel" aria-labelledby={`panel-tab-${tab}`}>
        {tab === "post" ? <p className="px-5 pt-4 text-body-sm text-muted">{stats}</p> : null}
        {children}
      </div>
    </Drawer>
  );
}
