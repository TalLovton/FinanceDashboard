import { lazy, Suspense } from "react";
import { BrowserRouter, Route, Routes } from "react-router";
import { he } from "@/copy/he";
import { AppShell, type ChromeData } from "@/design-system/shell";
import { ToastProvider } from "@/design-system/primitives/toast";
import { TooltipProvider } from "@/design-system/primitives/tooltip";
import { ThemeProvider } from "@/design-system/theme/ThemeProvider";
import DashboardPage from "@/pages/DashboardPage";
import ImportsPage from "@/pages/ImportsPage";
import PlanPage from "@/pages/PlanPage";
import SettingsPage from "@/pages/SettingsPage";
import TransactionsPage from "@/pages/TransactionsPage";

// Dev-only pages: the condition is a compile-time constant, so they and their chunks are dropped from production builds.
const TokensPage = import.meta.env.DEV ? lazy(() => import("@/dev/TokensPage")) : null;
const ComponentsPage = import.meta.env.DEV ? lazy(() => import("@/dev/ComponentsPage")) : null;

/** No data is fetched in M3b: the chrome is empty until M3c connects the Owner API. */
const EMPTY_CHROME: ChromeData = { months: [], availableViews: [1], sources: [], status: { state: "ok", bankOff: true } };

function DevRoute({ page: Page }: { page: React.LazyExoticComponent<() => React.JSX.Element> | null }) {
  return Page ? <Suspense fallback={<p>{he.common.loading}</p>}><Page /></Suspense> : null;
}

export default function App() {
  return (
    <ThemeProvider>
      <TooltipProvider>
        <ToastProvider>
          <BrowserRouter>
            <Routes>
              <Route element={<AppShell chrome={EMPTY_CHROME} />}>
                <Route index element={<DashboardPage />} />
                <Route path="transactions" element={<TransactionsPage />} />
                <Route path="plan" element={<PlanPage />} />
                <Route path="imports" element={<ImportsPage />} />
                <Route path="settings" element={<SettingsPage />} />
              </Route>
              {TokensPage ? <Route path="__tokens" element={<DevRoute page={TokensPage} />} /> : null}
              {ComponentsPage ? <Route path="__components" element={<DevRoute page={ComponentsPage} />} /> : null}
            </Routes>
          </BrowserRouter>
        </ToastProvider>
      </TooltipProvider>
    </ThemeProvider>
  );
}
