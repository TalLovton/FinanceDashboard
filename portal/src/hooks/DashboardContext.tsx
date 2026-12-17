import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import type { Dashboard } from "@/models";
import { dataOf, type Failure, type Remote } from "./remote";
import { useDashboard } from "./useDashboard";
import { useFilters, type Filters } from "./useFilters";

export interface DashboardContextValue {
  remote: Remote<Dashboard>;
  /** Last consistent snapshot: stays visible while reloading and after a failed reload. */
  data: Dashboard | undefined;
  failure: Failure | undefined;
  reload: () => void;
  filters: Filters;
  /** Months the server has reported, ascending. */
  months: readonly string[];
  /** The month the page is showing (URL param, else the latest known). */
  month: string | undefined;
}

const Ctx = createContext<DashboardContextValue | null>(null);

function mergeMonths(known: readonly string[], seen: readonly string[]): readonly string[] {
  const all = [...new Set([...known, ...seen])].sort();
  return all.length === known.length ? known : all;
}

/** One dashboard fetch for the whole app shell and pages; filters come from the URL. */
export function DashboardProvider({ children }: { children: ReactNode }) {
  const { filters } = useFilters();
  const { state, reload } = useDashboard(filters.month, filters);
  const data = dataOf(state);
  const [months, setMonths] = useState<readonly string[]>([]);
  // Derived state: the known month list only grows. It converges because mergeMonths returns `months` when nothing is new.
  const merged = data ? mergeMonths(months, [...data.trend.map((t) => t.month), data.month]) : months;
  if (merged !== months) setMonths(merged);

  const value = useMemo<DashboardContextValue>(() => ({
    remote: state, data,
    failure: state.status === "error" ? state.error : undefined,
    reload, filters, months,
    month: filters.month ?? data?.month ?? months[months.length - 1],
  }), [state, data, reload, filters, months]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useDashboardData(): DashboardContextValue {
  const v = useContext(Ctx);
  if (!v) throw new Error("useDashboardData must be used inside DashboardProvider");
  return v;
}
