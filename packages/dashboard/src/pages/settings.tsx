import { Link, Outlet } from "@tanstack/react-router";

// Some sections are built. The rest are listed, as in the design, and say so.
const SECTIONS = [
  "Publication",
  "Site design",
  "Site code",
  "Domain",
  "Email sending",
  "Team",
  "Tags and categories",
  "Agent keys and API",
  "Backups",
  "Danger zone",
] as const;

// The sections that are built, and where they live.
const BUILT = {
  Publication: "/settings/publication",
  "Site design": "/settings/design",
  "Site code": "/settings/code",
  "Email sending": "/settings/email",
  Team: "/settings/team",
  "Tags and categories": "/settings/labels",
  "Agent keys and API": "/settings/keys",
} as const;

/** The Settings page: a short menu on the left and the chosen section on the right. */
export function Settings() {
  return (
    <div className="flex flex-col gap-4 px-8 py-6 lg:flex-row lg:gap-8">
      <nav aria-label="Settings" className="shrink-0 lg:w-44">
        <h1 className="mb-3 text-2xl leading-8 font-semibold tracking-[-0.01em]">Settings</h1>
        <ul className="flex flex-wrap gap-1 lg:block">
          {SECTIONS.map((name) => (
            <li key={name}>
              {name in BUILT ? (
                <Link
                  to={BUILT[name as keyof typeof BUILT]}
                  className="flex h-8 items-center rounded-md px-2 text-[13px] text-muted hover:bg-hover hover:text-ink data-[status=active]:bg-selected data-[status=active]:font-medium data-[status=active]:text-accent-ink"
                >
                  {name}
                </Link>
              ) : (
                <span
                  title="This section is not built yet"
                  className="flex h-8 items-center rounded-md px-2 text-[13px] text-placeholder"
                >
                  {name}
                </span>
              )}
            </li>
          ))}
        </ul>
      </nav>
      <div className="min-w-0 max-w-[720px] flex-1">
        <Outlet />
      </div>
    </div>
  );
}
