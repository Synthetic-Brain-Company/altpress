import { createElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  Alert,
  Button,
  buttonClass,
  Card,
  CardHeader,
  Checkbox,
  CountBadge,
  DataTable,
  DescriptionList,
  Dialog,
  Drawer,
  EmptyState,
  Field,
  FileButton,
  IconButton,
  InlineError,
  Input,
  Kbd,
  List,
  Page,
  PageHeader,
  Pager,
  Pill,
  RowMenu,
  SearchInput,
  SectionHeader,
  Segmented,
  Select,
  SideNav,
  Skeleton,
  StatusPill,
  Switch,
  Tabs,
  Tag,
  Textarea,
} from "./index";

/** `createElement` with loose types, so a test can leave out props a part needs only in real use. */
const h = createElement as unknown as (
  type: unknown,
  props: object | null,
  ...children: unknown[]
) => ReactElement;
const html = (node: ReactNode) => renderToStaticMarkup(node);
const icon = (props: { size?: number }) => h("svg", { "data-icon": "x", width: props.size });

describe("Page, PageHeader, SectionHeader", () => {
  it("Page reads the side space from the token and picks one width", () => {
    const wide = html(h(Page, { width: "wide" }, "x"));
    expect(wide).toContain("max-w-content");
    expect(wide).toContain("px-(--page-pad-x)");
    expect(wide).toContain("py-(--page-pad-y)");
    expect(html(h(Page, { width: "form" }, "x"))).toContain("max-w-form");
    expect(html(h(Page, { width: "full" }, "x"))).not.toContain("max-w-");
  });

  it("PageHeader has one h1, an optional back link, description and buttons", () => {
    const out = html(
      h(PageHeader, {
        title: "Posts",
        back: h("a", { href: "/agents" }, "Agents"),
        description: "All your posts",
        meta: h("span", null, "Sent 2 days ago"),
        actions: h(Button, { kind: "primary" }, "New post"),
      }),
    );
    expect(out).toContain("Sent 2 days ago");
    expect(out.match(/<h1/g)).toHaveLength(1);
    expect(out).toContain("text-heading-lg");
    expect(out).toContain("Agents");
    expect(out).toContain("All your posts");
    expect(out).toContain("New post");
  });

  it("SectionHeader uses heading-md on a page and heading-sm in a card", () => {
    expect(html(h(SectionHeader, { title: "Sending" }))).toContain("text-heading-md");
    expect(html(h(SectionHeader, { title: "Sending", inCard: true }))).toContain("text-heading-sm");
    expect(html(h(SectionHeader, { title: "Sending", id: "sending" }))).toContain('id="sending"');
  });
});

describe("Button and IconButton", () => {
  it("has five kinds and three sizes that read the control heights", () => {
    const kinds = ["primary", "secondary", "ghost", "danger", "agent"] as const;
    const classes = kinds.map((kind) => html(h(Button, { kind }, "Go")));
    expect(new Set(classes).size).toBe(5);
    expect(classes[0]).toContain("bg-accent");
    expect(classes[0]).toContain("text-on-accent");
    expect(classes[3]).toContain("bg-danger-solid");
    expect(classes[4]).toContain("bg-agent-tint");
    expect(html(h(Button, { size: "sm" }, "Go"))).toContain("h-(--control-sm)");
    expect(html(h(Button, {}, "Go"))).toContain("h-(--control-md)");
    expect(html(h(Button, { size: "lg" }, "Go"))).toContain("h-(--control-lg)");
  });

  it("buttonClass gives a link the look of a button, the same as the Button part", () => {
    const link = buttonClass({ kind: "secondary", size: "sm" });
    expect(link).toContain("h-(--control-sm)");
    expect(link).toContain("border-subtle");
    expect(html(h(Button, { kind: "secondary", size: "sm" }, "Go"))).toContain(link);
    expect(buttonClass({})).toContain("h-(--control-md)");
  });

  it("is a button that does not submit by default, and busy means off with a spinner", () => {
    expect(html(h(Button, {}, "Go"))).toContain('type="button"');
    const busy = html(h(Button, { busy: true }, "Go"));
    expect(busy).toContain("disabled");
    expect(busy).toContain('aria-busy="true"');
    expect(busy).toContain("animate-spin");
  });

  it("Button can fill the width of its box", () => {
    expect(html(h(Button, { block: true }, "Email me a sign-in link"))).toContain("w-full");
    expect(html(h(Button, {}, "Save"))).not.toContain("w-full");
  });

  it("IconButton can be pressed, and then shows it with a word for screen readers and a fill", () => {
    const on = html(h(IconButton, { label: "Bold", icon, pressed: true }));
    expect(on).toContain('aria-pressed="true"');
    expect(on).toContain("bg-selected");
    const off = html(h(IconButton, { label: "Bold", icon, pressed: false }));
    expect(off).toContain('aria-pressed="false"');
    expect(off).not.toContain("bg-selected");
    expect(html(h(IconButton, { label: "Close", icon }))).not.toContain("aria-pressed");
  });

  it("IconButton always has a spoken name and a tooltip", () => {
    const out = html(h(IconButton, { label: "Close", icon }));
    expect(out).toContain('aria-label="Close"');
    expect(out).toContain('title="Close"');
    expect(out).toContain("h-(--control-sm)");
  });
});

describe("Field and controls", () => {
  it("Field joins the label to the control, and shows help or an error, not both", () => {
    const base = { label: "From name", htmlFor: "from", help: "Shown in the inbox" };
    const help = html(h(Field, base, h(Input, { id: "from" })));
    expect(help).toContain('for="from"');
    expect(help).toContain("From name");
    expect(help).toContain("Shown in the inbox");
    expect(help).not.toContain('role="alert"');
    const error = html(h(Field, { ...base, error: "Required" }, h(Input, { id: "from" })));
    expect(error).toContain("Required");
    expect(error).toContain('role="alert"');
    expect(error).not.toContain("Shown in the inbox");
  });

  it("inputs are 36 px tall, with 16 px text on a phone", () => {
    const input = html(h(Input, {}));
    expect(input).toContain("h-(--control-md)");
    expect(input).toContain("max-md:text-body-lg");
    expect(html(h(Select, {}, h("option", {}, "a")))).toContain("h-(--control-md)");
    expect(html(h(Textarea, {}))).toContain("min-h-");
  });

  it("SearchInput is a search box with an icon and a spoken name", () => {
    const out = html(
      h(SearchInput, { "aria-label": "Search titles", placeholder: "Search titles" }),
    );
    expect(out).toContain('type="search"');
    expect(out).toContain("<svg");
    expect(out).toContain('aria-label="Search titles"');
    expect(out).toContain("h-(--control-md)");
  });

  it("Switch says its state and Checkbox is a checkbox", () => {
    const on = html(h(Switch, { checked: true, onChange: () => {}, label: "Pause" }));
    expect(on).toContain('role="switch"');
    expect(on).toContain('aria-checked="true"');
    expect(on).toContain('aria-label="Pause"');
    expect(html(h(Switch, { checked: false, onChange: () => {}, label: "Pause" }))).toContain(
      'aria-checked="false"',
    );
    expect(html(h(Checkbox, { "aria-label": "Pick" }))).toContain('type="checkbox"');
  });
});

describe("Card and CardHeader", () => {
  it("Card has a border and no shadow, and can mark agent work", () => {
    const card = html(h(Card, {}, "x"));
    expect(card).toContain("border-subtle");
    expect(card).toContain("bg-raised");
    expect(card).not.toContain("shadow");
    expect(html(h(Card, { agent: true }, "x"))).toContain("border-l-agent-solid");
    expect(html(h(Card, { padding: "none" }, "x"))).not.toContain(" p-");
  });

  it("CardHeader shows a title, a note and one action", () => {
    const out = html(
      h(CardHeader, { title: "Readers", note: "Last 30 days", action: h("a", {}, "See all") }),
    );
    expect(out).toContain("text-heading-sm");
    expect(out).toContain("<h3");
    const top = html(h(CardHeader, { title: "Readers", id: "readers", as: "h2" }));
    expect(top).toContain('<h2 id="readers"');
    expect(out).toContain("Last 30 days");
    expect(out).toContain("See all");
  });
});

describe("Tabs, SideNav, Segmented", () => {
  const tabs = [
    { id: "all", label: "All", count: 12 },
    { id: "drafts", label: "Drafts" },
  ];

  it("Tabs have roles, mark the open tab and show counts", () => {
    const out = html(h(Tabs, { label: "Posts", tabs, value: "drafts", onChange: () => {} }));
    expect(out).toContain('role="tablist"');
    expect(out.match(/role="tab"/g)).toHaveLength(2);
    expect(out).toContain('aria-selected="true"');
    expect(out).toContain('aria-selected="false"');
    expect(out).toContain("12");
    expect(out).toContain("border-b-2");
    // Five tabs must not wrap on a phone.
    expect(out).toContain("whitespace-nowrap");
  });

  it("Tabs can carry ids and point at their panel", () => {
    const out = html(
      h(Tabs, {
        label: "Panel",
        tabs,
        value: "all",
        onChange: () => {},
        idPrefix: "panel-tab",
        controls: "panel-body",
      }),
    );
    expect(out).toContain('id="panel-tab-all"');
    expect(out).toContain('aria-controls="panel-body"');
  });

  it("Tabs let only the open tab take the Tab key", () => {
    const out = html(h(Tabs, { label: "Posts", tabs, value: "all", onChange: () => {} }));
    expect(out.match(/tabindex="0"/g)).toHaveLength(1);
    expect(out.match(/tabindex="-1"/g)).toHaveLength(1);
  });

  it("SideNav is a nav with the open item marked, 176 px wide", () => {
    const out = html(
      h(SideNav, {
        label: "Settings",
        items: [
          { id: "a", label: "General" },
          { id: "b", label: "Email" },
        ],
        value: "b",
        onChange: () => {},
      }),
    );
    expect(out).toContain("<nav");
    expect(out).toContain('aria-current="page"');
    expect(out).toContain("w-(--settings-nav-width)");
    // Below 1024 px the links sit in one row that scrolls sideways.
    expect(out).toContain("overflow-x-auto");
    expect(out).toContain("whitespace-nowrap");
  });

  it("Segmented is a group of two to four buttons, one pressed", () => {
    const out = html(
      h(Segmented, {
        label: "View",
        options: [
          { id: "d", label: "Desktop" },
          { id: "m", label: "Mobile" },
        ],
        value: "d",
        onChange: () => {},
      }),
    );
    expect(out).toContain("<fieldset");
    expect(out.match(/<button/g)).toHaveLength(2);
    expect(out.match(/aria-pressed="true"/g)).toHaveLength(1);
  });
});

describe("DataTable, List, DescriptionList", () => {
  type Row = { id: string; title: string; views: number };
  const rows: Row[] = [{ id: "1", title: "First", views: 1200 }];

  it("DataTable can be scrolled sideways with the keyboard", () => {
    const out = html(
      h(DataTable, {
        label: "Activity",
        columns: [{ key: "a", header: "A", cell: (row: { id: string }) => row.id }],
        rows: [{ id: "one" }],
        rowKey: (row: { id: string }) => row.id,
      }),
    );
    expect(out).toContain('tabindex="0"');
    expect(out).toContain("<section");
    expect(out).toContain('aria-label="Activity, scrolls sideways"');
  });

  it("DataTable is an outlined box with a shaded header and tall rows", () => {
    const out = html(
      h(DataTable, {
        label: "Posts",
        rows,
        rowKey: (r: Row) => r.id,
        columns: [
          { key: "title", header: "Title", cell: (r: Row) => r.title },
          { key: "views", header: "Views", align: "right", cell: (r: Row) => String(r.views) },
        ],
      }),
    );
    expect(out).toContain("<table");
    expect(out).toContain('aria-label="Posts"');
    expect(out).toContain("rounded-lg");
    expect(out).toContain("border-subtle");
    expect(out).toContain("relative");
    expect(out).toContain("overflow-x-auto");
    expect(out).toContain("bg-sidebar");
    expect(out).toContain("h-(--row-height)");
    expect(out).toContain("text-right");
    expect(out).toContain("First");
  });

  it("a column can have a width and a hidden header, and the table keeps its columns apart", () => {
    const out = html(
      h(DataTable, {
        label: "Posts",
        rows,
        rowKey: (r: Row) => r.id,
        columns: [
          { key: "title", header: "Title", cell: (r: Row) => r.title },
          {
            key: "menu",
            header: "Actions",
            headerHidden: true,
            width: "w-12",
            wrap: true,
            cell: () => "x",
          },
        ],
      }),
    );
    expect(out).toContain("table-fixed");
    // The first cell is cut with an ellipsis when it is long, the wrapping one is not.
    expect(out.match(/<td class="[^"]*\btruncate\b/g)).toHaveLength(1);
    expect(out).toContain("w-12");
    expect(out).toContain('<span class="sr-only">Actions</span>');
  });

  it("Pager shows where you are and two buttons that can be off", () => {
    const out = html(
      h(Pager, { summary: "1 to 10 of 42", onNext: () => {}, canPrevious: false, canNext: true }),
    );
    expect(out).toContain("1 to 10 of 42");
    expect(out).toContain("Previous");
    expect(out).toContain("Next");
    expect(out.match(/disabled=""/g)).toHaveLength(1);
    expect(out).toContain("text-caption");
  });

  it("List rows are 40 px with a title, a note and an action", () => {
    const out = html(
      h(List, {
        items: [{ id: "1", title: "Sent", meta: "2 days ago", action: h("a", {}, "Open") }],
      }),
    );
    expect(out).toContain("h-(--list-row-height)");
    expect(out).toContain("Sent");
    expect(out).toContain("2 days ago");
  });

  it("DescriptionList pairs a muted key with a value", () => {
    const out = html(h(DescriptionList, { items: [{ term: "Opens", detail: "42" }] }));
    expect(out).toContain("<dl");
    expect(out).toContain("<dt");
    expect(out).toContain("text-muted");
    expect(out).toContain("42");
  });
});

describe("StatusPill, Tag, CountBadge", () => {
  it("every status has an icon and a word, and the colours of DESIGN.md", () => {
    const table: Record<string, { word: string; colour: string }> = {
      draft: { word: "Draft", colour: "bg-element" },
      "agent-draft": { word: "Agent draft", colour: "bg-agent-tint" },
      "needs-approval": { word: "Needs approval", colour: "bg-warning-tint" },
      scheduled: { word: "Scheduled", colour: "bg-selected" },
      published: { word: "Published", colour: "bg-success-tint" },
      sending: { word: "Sending", colour: "bg-selected" },
      sent: { word: "Sent", colour: "bg-success-tint" },
      failed: { word: "Failed", colour: "bg-danger-tint" },
      unsubscribed: { word: "Unsubscribed", colour: "bg-element" },
    };
    for (const [status, want] of Object.entries(table)) {
      const out = html(h(StatusPill, { status: status as never }));
      expect(out, status).toContain(want.word);
      expect(out, status).toContain(want.colour);
      expect(out, status).toContain("<svg");
      expect(out, status).toContain("rounded-full");
    }
  });

  it("Pill is the icon and word behind every status, in six tones", () => {
    const tones = {
      neutral: "bg-element",
      agent: "bg-agent-tint",
      warning: "bg-warning-tint",
      indigo: "bg-selected",
      success: "bg-success-tint",
      danger: "bg-danger-tint",
    };
    for (const [tone, colour] of Object.entries(tones)) {
      const out = html(h(Pill, { tone, icon }, "Word"));
      expect(out, tone).toContain(colour);
      expect(out, tone).toContain("Word");
      expect(out, tone).toContain("<svg");
      expect(out, tone).toContain("rounded-full");
    }
  });

  it("Tag never uses a status colour, and CountBadge has three looks", () => {
    const tag = html(h(Tag, {}, "news"));
    expect(tag).toContain("bg-element");
    expect(tag).not.toMatch(/success|danger|warning|agent/);
    expect(html(h(CountBadge, { kind: "agent" }, "3"))).toContain("bg-agent-solid");
    expect(html(h(CountBadge, { kind: "danger" }, "3"))).toContain("bg-danger-solid");
    expect(html(h(CountBadge, {}, "3"))).toContain("bg-element");
  });
});

describe("Alert and InlineError", () => {
  it("has five kinds, each with its own tint, and a title and action", () => {
    const kinds = ["info", "success", "warning", "danger", "agent"] as const;
    const tints = [
      "bg-selected",
      "bg-success-tint",
      "bg-warning-tint",
      "bg-danger-tint",
      "bg-agent-tint",
    ];
    kinds.forEach((kind, i) => {
      const out = html(
        h(Alert, { kind, title: "Heads up", actions: h("a", {}, "Fix") }, "Body text"),
      );
      expect(out, kind).toContain(tints[i] as string);
      expect(out, kind).toContain("Heads up");
      expect(out, kind).toContain("Body text");
      expect(out, kind).toContain("Fix");
      expect(out, kind).toContain("<svg");
    });
  });

  it("a danger alert is announced at once, and the others politely", () => {
    expect(html(h(Alert, { kind: "danger" }, "x"))).toContain('role="alert"');
    expect(html(h(Alert, { kind: "info" }, "x"))).toContain('role="status"');
    // A note that is a calm report, not an interruption, can be polite even in red.
    expect(html(h(Alert, { kind: "danger", role: "status" }, "x"))).toContain('role="status"');
  });

  it("InlineError shows an icon and danger text", () => {
    const out = html(h(InlineError, {}, "Could not save"));
    expect(out).toContain("text-danger-ink");
    expect(out).toContain("<svg");
    expect(out).toContain("Could not save");
  });
});

describe("EmptyState and Skeleton", () => {
  it("EmptyState has a title, one sentence and one next step", () => {
    const out = html(
      h(
        EmptyState,
        { icon, title: "No posts yet", action: h(Button, { kind: "primary" }, "Write a post") },
        "Your first post shows up here.",
      ),
    );
    expect(out).toContain("No posts yet");
    expect(out).toContain("Your first post shows up here.");
    expect(out).toContain("Write a post");
  });

  it("Skeleton rows are hidden from screen readers and appear after a short wait", () => {
    const out = html(h(Skeleton, { rows: 3, delayMs: 0 }));
    expect(out.match(/animate-pulse/g)).toHaveLength(3);
    expect(out).toContain('aria-hidden="true"');
    expect(html(h(Skeleton, { rows: 3 }))).not.toContain("animate-pulse");
  });
});

describe("Drawer and Dialog", () => {
  it("a closed Drawer shows nothing", () => {
    expect(html(h(Drawer, { open: false, title: "Publish", onClose: () => {} }, "x"))).toBe("");
  });

  it("an open Drawer is a 384 px panel with a scrim, a title and a close button", () => {
    const out = html(
      h(
        Drawer,
        {
          open: true,
          title: "Publish",
          onClose: () => {},
          footer: h(Button, { kind: "primary" }, "Publish now"),
        },
        "body",
      ),
    );
    expect(out).toContain('role="dialog"');
    expect(out).toContain('aria-modal="true"');
    expect(out).toContain('aria-label="Publish"');
    expect(out).toContain("max-w-(--drawer-width)");
    expect(out).toContain("shadow-3");
    expect(out).toContain("bg-scrim");
    expect(out).toContain("z-(--z-drawer)");
    expect(out).toContain('aria-label="Close"');
    expect(out).toContain("Publish now");
  });

  it("a Drawer can slide in from the left and name its close button", () => {
    const out = html(
      h(
        Drawer,
        { open: true, title: "Menu", onClose: () => {}, side: "left", closeLabel: "Close menu" },
        "links",
      ),
    );
    expect(out).toContain("left-0");
    expect(out).toContain("border-r");
    expect(out).not.toContain("right-0");
    expect(out).toContain('aria-label="Close menu"');
  });

  it("a flush Drawer has no padding around its content", () => {
    const flush = html(h(Drawer, { open: true, title: "M", onClose: () => {}, flush: true }, "x"));
    const padded = html(h(Drawer, { open: true, title: "M", onClose: () => {} }, "x"));
    expect(flush).not.toContain("overflow-y-auto p-5");
    expect(padded).toContain("overflow-y-auto p-5");
  });

  it("a pinned Drawer sits beside the page from 1024 px, has no scrim, and stays in the page when shut", () => {
    const open = html(
      h(Drawer, { open: true, title: "Post panel", onClose: () => {}, pinned: true }, "body"),
    );
    expect(open).toContain("<aside");
    expect(open).toContain('aria-label="Post panel"');
    expect(open).toContain("lg:w-(--drawer-width)");
    expect(open).not.toContain("bg-scrim");
    expect(open).not.toContain('aria-modal="true"');
    expect(open).toContain('aria-label="Close"');
    const shut = html(
      h(Drawer, { open: false, title: "Post panel", onClose: () => {}, pinned: true }, "body"),
    );
    expect(shut).toContain("hidden");
    expect(shut).toContain("body");
  });

  it("a pinned Drawer can hold tabs in its header in place of a title", () => {
    const out = html(
      h(
        Drawer,
        {
          open: true,
          title: "Post panel",
          onClose: () => {},
          pinned: true,
          header: h("span", null, "TABS"),
        },
        "body",
      ),
    );
    expect(out).toContain("TABS");
    expect(out).not.toContain("<h2");
  });

  it("an open Dialog is a centred 480 px box on its own layer", () => {
    const out = html(h(Dialog, { open: true, title: "Delete post", onClose: () => {} }, "Sure?"));
    expect(out).toContain('role="dialog"');
    expect(out).toContain("max-w-(--dialog-width)");
    expect(out).toContain("rounded-xl");
    expect(out).toContain("z-(--z-dialog)");
    expect(out).toContain("Sure?");
    expect(html(h(Dialog, { open: false, title: "x", onClose: () => {} }))).toBe("");
  });
});

describe("RowMenu", () => {
  it("the trigger has a spoken name and no typed-in text size", () => {
    const out = html(h(RowMenu, { label: "Actions for First" }, "x"));
    expect(out).toContain('aria-label="Actions for First"');
    expect(out).not.toMatch(/text-\[\d+px\]/);
  });
});

describe("Kbd", () => {
  it("shows a key name, and stays readable on a main button", () => {
    expect(html(h(Kbd, null, "J"))).toContain("border-subtle");
    const on = html(h(Kbd, { onAccent: true }, "A"));
    expect(on).toContain("bg-on-accent/20");
    expect(on).not.toContain("border-subtle");
  });
});

describe("FileButton", () => {
  it("hides the real input and draws a label as a button with an icon", () => {
    const out = html(
      h(FileButton, { id: "pick", accept: ".csv", onFile: () => {} }, "Choose a file"),
    );
    expect(out).toContain('type="file"');
    expect(out).toContain('accept=".csv"');
    expect(out).toContain("sr-only");
    expect(out).toContain('for="pick"');
    expect(out).toMatch(/<svg[^>]*aria-hidden="true"/);
    expect(out).toContain("Choose a file");
    expect(out).toContain("h-(--control-sm)");
  });
});
