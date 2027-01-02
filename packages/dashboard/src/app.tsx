import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import {
  createRootRoute,
  createRoute,
  createRouter,
  Navigate,
  Outlet,
  RouterProvider,
  useRouterState,
} from "@tanstack/react-router";
import { createContext, useContext, useRef, useState } from "react";
import { BottomBar } from "./components/bottom-bar";
import { PhoneMenu } from "./components/phone-menu";
import { Sidebar } from "./components/sidebar";
import { type ParentPath, Topbar } from "./components/topbar";
import { approvalsApi } from "./lib/approvals";
import { authClient } from "./lib/auth-client";
import { settingsApi } from "./lib/settings-api";
import { applyTheme, getStoredTheme, resolveTheme, type Theme } from "./lib/theme";
import { useNewPost } from "./lib/use-new-post";
import { ActivityLog } from "./pages/activity-log";
import { AgentKeys } from "./pages/agent-keys";
import { Agents } from "./pages/agents";
import { AnalyticsPage } from "./pages/analytics";
import { Approvals } from "./pages/approvals";
import { ComingSoon } from "./pages/coming-soon";
import { DataPage } from "./pages/data";
import { EmailPreview } from "./pages/email-preview";
import { EmailSending } from "./pages/email-sending";
import { Home } from "./pages/home";
import { IssueReportPage } from "./pages/issue-report";
import { Labels } from "./pages/labels";
import { ListHealth } from "./pages/list-health";
import { Media } from "./pages/media";
import { Newsletter } from "./pages/newsletter";
import { NewsletterWriting } from "./pages/newsletter-writing";
import { PostEditor } from "./pages/post-editor";
import { Posts } from "./pages/posts";
import { PublicationPage } from "./pages/publication";
import { Research } from "./pages/research";
import { Settings } from "./pages/settings";
import { SetupWizard } from "./pages/setup-wizard";
import { SignIn } from "./pages/sign-in";
import { SiteCodePage } from "./pages/site-code";
import { SiteDesignPage } from "./pages/site-design";
import { Subscribers } from "./pages/subscribers";
import { Team } from "./pages/team";

export interface DashboardProps {
  /** The publication's name, for the sign-in page and the side menu. */
  siteName: string;
  /** The site's domain, for example example.com. */
  domain: string;
}

const SiteContext = createContext<DashboardProps>({ siteName: "AltPress", domain: "" });

const TITLES = {
  "/": "Home",
  "/posts": "Posts",
  "/newsletter": "Newsletter",
  "/subscribers": "Subscribers",
  "/subscribers/health": "Subscribers › List health",
  "/analytics": "Analytics",
  "/agents": "Agents",
  "/agents/research": "Agents › Research",
  "/agents/newsletter": "Agents › Newsletter writing",
  "/agents/activity": "Agents › Activity log",
  "/approvals": "Approvals",
  "/data": "Import and export",
  "/settings": "Settings",
  "/settings/email": "Settings › Email sending",
  "/settings/publication": "Settings › Publication",
  "/settings/design": "Settings › Site design",
  "/settings/code": "Settings › Site code",
  "/settings/team": "Settings › Team",
  "/settings/labels": "Settings › Tags and categories",
  "/settings/keys": "Settings › Agent keys and API",
  "/help": "Help and docs",
} as const;

/** The screen an earlier step of the title links to: the first part of the address. */
function parentOf(path: string): ParentPath | undefined {
  const first = `/${path.split("/")[1] ?? ""}`;
  return ["/posts", "/newsletter", "/subscribers", "/agents", "/settings"].includes(first)
    ? (first as ParentPath)
    : undefined;
}

function useSession() {
  return useQuery({
    queryKey: ["session"],
    queryFn: async () => (await authClient().getSession()).data,
  });
}

function Frame() {
  const site = useContext(SiteContext);
  const path = useRouterState({ select: (state) => state.location.pathname });
  const session = useSession();
  // Only the owner can read setup state. Anyone else gets an error here and sees no wizard.
  const setup = useQuery({
    queryKey: ["setup"],
    queryFn: settingsApi.setup,
    enabled: Boolean(session.data),
  });
  // The badge in the side menu. Only the owner and editors can read approvals, so others get no badge.
  const waiting = useQuery({
    queryKey: ["approvals", "waiting"],
    queryFn: approvalsApi.waiting,
    enabled: Boolean(session.data),
    refetchInterval: 60_000,
  });
  const [theme, setTheme] = useState<Theme>(getStoredTheme);
  const newPost = useNewPost();
  const [menuOpen, setMenuOpen] = useState(false);
  const moreButton = useRef<HTMLButtonElement>(null);

  if (session.isPending) return null;
  if (session.isError) {
    return (
      <p role="alert" className="p-8 text-[13px] text-danger-ink">
        We could not check your sign-in. Reload the page to try again.
      </p>
    );
  }
  if (!session.data) return <Navigate to="/sign-in" />;
  if (setup.isPending) return null;
  if (setup.data && !setup.data.completed) return <Navigate to="/setup" />;

  const resolved = resolveTheme(theme);
  const inEditor = path.startsWith("/posts/");
  const title = inEditor
    ? "Posts › Editor"
    : path.startsWith("/newsletter/")
      ? "Newsletter › Report"
      : ((TITLES as Record<string, string>)[path] ?? "AltPress");

  function toggleTheme() {
    const next: Theme = resolved === "dark" ? "light" : "dark";
    applyTheme(next);
    setTheme(next);
  }

  async function signOut() {
    await authClient().signOut();
    window.location.assign("/admin/sign-in");
  }

  const sidebar = {
    approvalsWaiting: waiting.data?.counts.waiting,
    siteName: site.siteName,
    domain: site.domain,
    userName: session.data.user.name,
    resolvedTheme: resolved,
    onToggleTheme: toggleTheme,
    onSignOut: signOut,
  };

  return (
    <div className="flex h-dvh overflow-hidden">
      <Sidebar {...sidebar} />
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <Topbar title={title} parent={parentOf(path)} newPost={inEditor ? undefined : newPost} />
        {/* "relative" makes the page area the box that absolute items (hidden screen-reader words
            in table rows) belong to, so they are clipped by it and cannot stretch the window. */}
        <main data-app-main className="relative min-h-0 flex-1 overflow-y-auto">
          <Outlet />
        </main>
        <BottomBar
          approvalsWaiting={waiting.data?.counts.waiting}
          moreRef={moreButton}
          onOpenMore={() => setMenuOpen(true)}
        />
      </div>
      <PhoneMenu open={menuOpen} onClose={() => setMenuOpen(false)} returnFocus={moreButton}>
        <Sidebar {...sidebar} variant="sheet" onNavigate={() => setMenuOpen(false)} />
      </PhoneMenu>
    </div>
  );
}

function SignInPage() {
  const site = useContext(SiteContext);
  return <SignIn siteName={site.siteName} domain={site.domain} />;
}

function SetupPage() {
  const site = useContext(SiteContext);
  const session = useSession();
  if (session.isPending) return null;
  if (session.isError || !session.data) return <Navigate to="/sign-in" />;
  return <SetupWizard siteName={site.siteName} domain={site.domain} />;
}

const rootRoute = createRootRoute({ component: Outlet });
const setupRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/setup",
  component: SetupPage,
});
const signInRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/sign-in",
  component: SignInPage,
});
const frameRoute = createRoute({
  getParentRoute: () => rootRoute,
  id: "frame",
  component: Frame,
});

function page<P extends string>(path: P, component: () => React.JSX.Element) {
  return createRoute({ getParentRoute: () => frameRoute, path, component });
}

function soon<P extends keyof typeof TITLES>(path: P) {
  return page(path, () => <ComingSoon title={TITLES[path]} />);
}

function HomeRoute() {
  return <Home userName={useSession().data?.user.name ?? null} />;
}

function EmailSendingPage() {
  return <EmailSending domain={useContext(SiteContext).domain} />;
}

function SiteDesignRoute() {
  const site = useContext(SiteContext);
  return <SiteDesignPage siteName={site.siteName} domain={site.domain} />;
}

function AgentKeysRoute() {
  const site = useContext(SiteContext);
  return <AgentKeys siteName={site.siteName} domain={site.domain} />;
}

function PostEditorRoute() {
  const { id } = postEditorRoute.useParams();
  return <PostEditor id={id} />;
}

const postEditorRoute = createRoute({
  getParentRoute: () => frameRoute,
  path: "/posts/$id",
  component: PostEditorRoute,
});

function EmailPreviewRoute() {
  const { id } = emailPreviewRoute.useParams();
  return <EmailPreview id={id} />;
}

const emailPreviewRoute = createRoute({
  getParentRoute: () => frameRoute,
  path: "/posts/$id/email",
  component: EmailPreviewRoute,
});

function IssueReportRoute() {
  const { id } = issueReportRoute.useParams();
  return <IssueReportPage id={id} />;
}

const issueReportRoute = createRoute({
  getParentRoute: () => frameRoute,
  path: "/newsletter/$id",
  component: IssueReportRoute,
});

const settingsRoute = page("/settings", Settings);
const settingsIndexRoute = createRoute({
  getParentRoute: () => settingsRoute,
  path: "/",
  component: () => <Navigate to="/settings/email" replace />,
});
const settingsKeysRoute = createRoute({
  getParentRoute: () => settingsRoute,
  path: "/keys",
  component: AgentKeysRoute,
});
const settingsTeamRoute = createRoute({
  getParentRoute: () => settingsRoute,
  path: "/team",
  component: Team,
});
const settingsLabelsRoute = createRoute({
  getParentRoute: () => settingsRoute,
  path: "/labels",
  component: Labels,
});
const settingsPublicationRoute = createRoute({
  getParentRoute: () => settingsRoute,
  path: "/publication",
  component: PublicationPage,
});
const settingsDesignRoute = createRoute({
  getParentRoute: () => settingsRoute,
  path: "/design",
  component: SiteDesignRoute,
});
const settingsCodeRoute = createRoute({
  getParentRoute: () => settingsRoute,
  path: "/code",
  component: SiteCodePage,
});
const settingsEmailRoute = createRoute({
  getParentRoute: () => settingsRoute,
  path: "/email",
  component: EmailSendingPage,
});

const routeTree = rootRoute.addChildren([
  signInRoute,
  setupRoute,
  frameRoute.addChildren([
    page("/", HomeRoute),
    page("/posts", Posts),
    page("/media", Media),
    postEditorRoute,
    emailPreviewRoute,
    page("/newsletter", Newsletter),
    issueReportRoute,
    page("/subscribers", Subscribers),
    page("/subscribers/health", ListHealth),
    page("/analytics", AnalyticsPage),
    page("/agents", Agents),
    page("/agents/research", Research),
    page("/agents/newsletter", NewsletterWriting),
    page("/agents/activity", ActivityLog),
    page("/approvals", Approvals),
    page("/data", DataPage),
    settingsRoute.addChildren([
      settingsIndexRoute,
      settingsPublicationRoute,
      settingsDesignRoute,
      settingsCodeRoute,
      settingsEmailRoute,
      settingsTeamRoute,
      settingsLabelsRoute,
      settingsKeysRoute,
    ]),
    soon("/help"),
  ]),
]);

const router = createRouter({ routeTree, basepath: "/admin", defaultPreload: "intent" });

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}

const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });

/** The dashboard. Astro mounts it at /admin as one client-only island. */
export function Dashboard(props: DashboardProps) {
  return (
    <SiteContext.Provider value={props}>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </SiteContext.Provider>
  );
}
