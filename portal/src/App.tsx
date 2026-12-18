import { lazy, Suspense, type ReactNode } from "react";
import { BrowserRouter, Route, Routes } from "react-router";
import { maskId } from "@/components/finance";
import { he } from "@/copy/he";
import type { DataState } from "@/design-system/patterns";
import { AppShell, type ChromeData } from "@/design-system/shell";
import { Skeleton } from "@/design-system/primitives/skeleton";
import { ToastProvider, useToast } from "@/design-system/primitives/toast";
import { TooltipProvider } from "@/design-system/primitives/tooltip";
import { ThemeProvider } from "@/design-system/theme/ThemeProvider";
import { DashboardProvider, useDashboardData } from "@/hooks/DashboardContext";
import type { ViewMonths } from "@/hooks/useFilters";
import { useSync } from "@/hooks/useSync";

// Dev-only pages: the condition is a compile-time constant, so they and their chunks are dropped from production builds.
// Each page is its own chunk: the charting library and the overlays load with the page that needs them, not at start-up.
const DashboardPage = lazy(() => import("@/pages/DashboardPage"));
const ImportsPage = lazy(() => import("@/pages/ImportsPage"));
const PlanPage = lazy(() => import("@/pages/PlanPage"));
const SettingsPage = lazy(() => import("@/pages/SettingsPage"));
const TransactionsPage = lazy(() => import("@/pages/TransactionsPage"));
const TokensPage = import.meta.env.DEV ? lazy(() => import("@/dev/TokensPage")) : null;
const ComponentsPage = import.meta.env.DEV ? lazy(() => import("@/dev/ComponentsPage")) : null;

function DevRoute({ page: Page }: { page: React.LazyExoticComponent<() => React.JSX.Element> | null }) {
  return Page ? <Suspense fallback={<p>{he.common.loading}</p>}><Page /></Suspense> : null;
}

const ALL_VIEWS: readonly ViewMonths[] = [1, 3, 6, 12];

/** Builds the top bar data from the dashboard and the sync button. `409 BANK_DISABLED` is shown as information. */
function ConnectedShell() {
  const dash = useDashboardData();
  const { sync, state } = useSync();
  const toast = useToast();
  const { data, remote, failure } = dash;
  const status: DataState = state.status === "running" || (remote.status === "loading" && data !== undefined) ? "syncing" : failure || state.status === "failed" ? "failed" : "ok";

  async function onRefresh(): Promise<void> {
    const result = await sync();
    if (result === "disabled") toast({ title: he.sync.disabledTitle, description: he.sync.disabledBody, variant: "info" });
    dash.reload();
  }

  const chrome: ChromeData = {
    months: dash.months,
    availableViews: ALL_VIEWS.filter((v) => v <= Math.max(dash.months.length, 1)),
    sources: (data?.sources ?? []).map((s) => ({ id: s.id, label: `${s.kind === "card" ? he.settingsPage.card : he.settingsPage.checking} ${maskId(s.id)}` })),
    status: { state: status, asOf: data?.asOf, demo: data?.demo, bankOff: true },
    onRefresh: () => void onRefresh(),
  };
  return <AppShell chrome={chrome} />;
}

function Page({ children }: { children: ReactNode }) {
  return <Suspense fallback={<Skeleton className="h-48 w-full" />}>{children}</Suspense>;
}

/** All routes, without a router, so tests can mount them in a MemoryRouter. */
export function AppRoutes() {
  return (
    <DashboardProvider>
      <Routes>
        <Route element={<ConnectedShell />}>
          <Route index element={<Page><DashboardPage /></Page>} />
          <Route path="transactions" element={<Page><TransactionsPage /></Page>} />
          <Route path="plan" element={<Page><PlanPage /></Page>} />
          <Route path="imports" element={<Page><ImportsPage /></Page>} />
          <Route path="settings" element={<Page><SettingsPage /></Page>} />
        </Route>
        {TokensPage ? <Route path="__tokens" element={<DevRoute page={TokensPage} />} /> : null}
        {ComponentsPage ? <Route path="__components" element={<DevRoute page={ComponentsPage} />} /> : null}
      </Routes>
    </DashboardProvider>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <TooltipProvider>
        <ToastProvider>
          <BrowserRouter>
            <AppRoutes />
          </BrowserRouter>
        </ToastProvider>
      </TooltipProvider>
    </ThemeProvider>
  );
}
