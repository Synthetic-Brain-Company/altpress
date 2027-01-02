import { Page, PageHeader, SideNav } from "@altpress/ui";
import { Outlet, useNavigate, useRouterState } from "@tanstack/react-router";

// Only the sections that are built are shown. Domain, Backups and Danger zone come back when they exist.
const SECTIONS = [
  { id: "publication", label: "Publication", to: "/settings/publication" },
  { id: "design", label: "Site design", to: "/settings/design" },
  { id: "code", label: "Site code", to: "/settings/code" },
  { id: "email", label: "Email sending", to: "/settings/email" },
  { id: "team", label: "Team", to: "/settings/team" },
  { id: "labels", label: "Tags and categories", to: "/settings/labels" },
  { id: "keys", label: "Agent keys and API", to: "/settings/keys" },
] as const;

/** The Settings page: the title across the top, a short menu on the left, the chosen section on the right. */
export function Settings() {
  const navigate = useNavigate();
  const path = useRouterState({ select: (state) => state.location.pathname });
  const open = SECTIONS.find((section) => path.startsWith(section.to))?.id ?? "";

  return (
    <Page>
      <PageHeader title="Settings" />
      <div className="flex flex-col gap-6 lg:flex-row lg:gap-8">
        <SideNav
          label="Settings"
          items={SECTIONS.map(({ id, label }) => ({ id, label }))}
          value={open}
          onChange={(id) => {
            const section = SECTIONS.find((item) => item.id === id);
            if (section) void navigate({ to: section.to });
          }}
        />
        <div className="min-w-0 max-w-form flex-1">
          <Outlet />
        </div>
      </div>
    </Page>
  );
}
