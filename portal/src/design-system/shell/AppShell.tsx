import { Outlet, useLocation } from "react-router";
import { he } from "@/copy/he";
import { useIsDesktop } from "@/hooks/useMediaQuery";
import { useSidebarState } from "@/hooks/useSidebarState";
import { BottomNav } from "./BottomNav";
import { NAV_ITEMS } from "./nav";
import { Sidebar } from "./Sidebar";
import { TopBar, type ChromeData } from "./TopBar";

export interface AppShellProps {
  chrome: ChromeData;
}

function useTitle(): string {
  const { pathname } = useLocation();
  const item = NAV_ITEMS.find((n) => (n.end ? pathname === n.to : pathname.startsWith(n.to)));
  return item?.label ?? he.app.title;
}

/** Layout route: sidebar (desktop) or bottom nav (mobile), top bar, and the page outlet. */
export function AppShell({ chrome }: AppShellProps) {
  const isDesktop = useIsDesktop();
  const { collapsed, toggle } = useSidebarState();
  const title = useTitle();
  return (
    <div className="flex min-h-dvh bg-canvas text-fg">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:z-70 focus:bg-surface focus:p-3">{he.nav.skip}</a>
      {isDesktop ? <Sidebar collapsed={collapsed} onToggle={toggle} /> : null}
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar {...chrome} title={title} isDesktop={isDesktop} />
        <main id="main" className="mx-auto w-full max-w-300 flex-1 px-4 py-6 pb-24 md:px-8 md:pb-8">
          <Outlet />
        </main>
      </div>
      {isDesktop ? null : <BottomNav />}
    </div>
  );
}

