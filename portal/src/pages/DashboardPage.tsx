import { Link, useNavigate } from "react-router";
import { CategoryBreakdown, KpiCard, SavingsCard, TopTenList, WarningCard, type WarningGroup } from "@/components/finance";
import { he } from "@/copy/he";
import { lazy, Suspense } from "react";
import { Skeleton } from "@/design-system/primitives/skeleton";
import { CoverageNotice, EmptyState, ErrorState } from "@/design-system/patterns";
import { useDashboardData } from "@/hooks/DashboardContext";
import { useFilters } from "@/hooks/useFilters";
import { useTrend } from "@/hooks/useTrend";
import type { Dashboard } from "@/models";
import { formatShortDate } from "@/utils/dates";
import { AskButton } from "./AskButton";

// recharts is the heaviest dependency: the numbers paint first, the chart follows when its chunk arrives.
const TrendChart = lazy(() => import("@/design-system/charts").then((m) => ({ default: m.TrendChart })));

type KpiKey = keyof Dashboard["scope"];

function scopeLabel(d: Dashboard | undefined, key: KpiKey): string {
  return d?.scope[key] === "filtered" ? he.kpi.filteredScope : he.kpi.householdScope;
}

export default function DashboardPage() {
  const { data: d, remote, failure, reload, month } = useDashboardData();
  const { filters, setFilters } = useFilters();
  const navigate = useNavigate();
  const trend = useTrend(d?.trend, month, filters.sourceId, filters.view, d?.dataVersion);
  const loading = d === undefined && remote.status !== "error";
  const error = d === undefined && failure ? { message: failure.message, traceId: failure.traceId, onRetry: reload } : undefined;

  if (error) return <ErrorState {...error} />;
  if (d && d.sources.length === 0) {
    return <EmptyState title={he.dashboardPage.noData} description={he.states.emptyImport}
      action={<Link className="text-info underline" to="/imports">{he.dashboardPage.goImport}</Link>} />;
  }

  const period = d ? `${formatShortDate(d.coverage.window.start)}–${formatShortDate(d.coverage.window.end)}` : "";
  const showTransactions = (extra: Record<string, string> = {}) => {
    const p = new URLSearchParams();
    if (month) p.set("month", month);
    if (filters.sourceId) p.set("sourceId", filters.sourceId);
    for (const [k, v] of Object.entries(extra)) p.set(k, v);
    void navigate(`/transactions?${p.toString()}`);
  };
  const onWarning = (_g: WarningGroup, ids: string[], category?: string) =>
    showTransactions(category ? { category } : ids.length ? { ids: ids.join(",") } : {});
  const kpi = (key: KpiKey, label: string, value: number | null | undefined, formula: string, extra: Partial<Parameters<typeof KpiCard>[0]> = {}) => (
    <KpiCard label={label} value={value ?? null} period={period} scope={scopeLabel(d, key)} partial={d?.coverage.partial}
      loading={loading} explanation={{ formula, period, onShowTransactions: () => showTransactions() }} {...extra} />
  );
  const k = d?.kpis;

  return (
    <div className="flex flex-col gap-6">
      <CoverageNotice partial={d?.coverage.partial ?? false} start={d?.coverage.start ?? null} end={d?.coverage.end ?? null} />
      <div className="grid grid-cols-1 gap-4 xs:grid-cols-2 lg:grid-cols-4">
        {kpi("kpis.expense", he.kpi.expense, k?.expense, he.kpi.formulas.expense, { deltaTenths: k?.changePctTenths, deltaKind: "spend" })}
        {kpi("kpis.averageDaily", he.kpi.averageDaily, k?.averageDaily, he.kpi.formulas.averageDaily, { unit: he.kpi.perDay })}
        {kpi("kpis.netCashflow", he.kpi.netCashflow, k?.netCashflow, he.kpi.formulas.netCashflow, { explicitPlus: true })}
        {kpi("kpis.actualIncome", he.kpi.actualIncome, k?.actualIncome, he.kpi.formulas.actualIncome, { explicitPlus: true })}
      </div>
      <div className="grid grid-cols-1 gap-4 xs:grid-cols-2">
        {kpi("kpis.cardNet", he.kpi.cardNet, k?.cardNet, he.kpi.formulas.cardNet)}
        {kpi("kpis.bankBalance", he.kpi.bankBalance, k?.bankBalance, he.kpi.formulas.netCashflow, { unknownText: he.kpi.balanceUnknown })}
      </div>
      <div className="flex flex-col gap-3">
        <SavingsCard plan={d?.plan} loading={loading} />
        <div><AskButton dashboard={d} category={filters.category} /></div>
      </div>
      <CategoryBreakdown rows={d?.categoryBreakdown} loading={loading} selected={filters.category}
        onSelect={(category) => (category ? showTransactions({ category }) : setFilters({ category: undefined }))} />
      <WarningCard warnings={d?.warnings} loading={loading} onShowTransactions={onWarning} />
      <TopTenList items={d?.topExpenses} loading={loading} />
      <Suspense fallback={<Skeleton className="h-72 w-full" />}><TrendChart points={trend} loading={loading} /></Suspense>
    </div>
  );
}
