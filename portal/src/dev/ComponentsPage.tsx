/** Dev-only gallery (/__components): every component in every state, from a synthetic snapshot. Not in the build. */
import { useState } from "react";
import snapshotJson from "@snapshot/p1-snapshot-v1.json";
import { CategoryBreakdown, KpiCard, SavingsCard, TopTenList, TransactionCardList, TransactionTable, WarningCard } from "@/components/finance";
import { he } from "@/copy/he";
import { TrendChart } from "@/design-system/charts";
import { CoverageNotice, DataStatus, EmptyState, ErrorState } from "@/design-system/patterns";
import { Switch } from "@/design-system/primitives/switch";
import { Tabs, TabsList, TabsTrigger } from "@/design-system/primitives/tabs";
import { useTheme, type ThemeChoice } from "@/design-system/theme/ThemeProvider";
import type { Dashboard, Transaction } from "@/models";
import { formatShortDate } from "@/utils/dates";

const snap = snapshotJson as unknown as Dashboard;
const err = { traceId: "a1b2c3d4e5f60718", onRetry: () => undefined };

const TXNS: Transaction[] = snap.topExpenses.map((t, i) => ({
  ...t, currency: "ILS", categoryOrigin: "source", cycle: null, revision: 1, amountAgorot: -t.amountAgorot,
  status: i === 1 ? "pending" : "posted", kind: i === 2 ? "refund" : i === 3 ? "settlement" : "expense",
}));

function Variant({ name, children }: { name: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <p className="text-caption font-medium text-fg-muted">{name}</p>
      {children}
    </div>
  );
}

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-h2 font-bold">{title}</h2>
      <div className="grid gap-4 md:grid-cols-2">{children}</div>
    </section>
  );
}

function Kpis() {
  const k = snap.kpis;
  const explanation = (formula: string) => ({ formula, period: `${formatShortDate(snap.coverage.window.start)}–${formatShortDate(snap.coverage.window.end)}`, onShowTransactions: () => undefined });
  const base = { period: snap.month, explanation: explanation(he.kpi.formulas.expense) };
  return (
    <Block title="KpiCard">
      <Variant name={he.tokensPage.states.ready}><KpiCard {...base} label={he.kpi.expense} value={k.expense} deltaTenths={k.changePctTenths} deltaKind="spend" /></Variant>
      <Variant name="savings ↑"><KpiCard {...base} label={he.savings.progress} value={snap.plan.confirmedSavings} deltaTenths={120} deltaKind="savings" /></Variant>
      <Variant name="cashflow +"><KpiCard {...base} label={he.kpi.netCashflow} value={k.netCashflow} explicitPlus scope={he.kpi.householdScope} /></Variant>
      <Variant name="negative"><KpiCard {...base} label={he.kpi.netCashflow} value={-120050} explicitPlus /></Variant>
      <Variant name="unknown (balance)"><KpiCard {...base} label={he.kpi.bankBalance} value={k.bankBalance} unknownText={he.kpi.balanceUnknown} /></Variant>
      <Variant name={he.tokensPage.states.partial}><KpiCard {...base} label={he.kpi.expense} value={k.expense} deltaTenths={null} partial /></Variant>
      <Variant name={he.tokensPage.states.loading}><KpiCard {...base} label={he.kpi.expense} value={null} loading /></Variant>
      <Variant name={he.tokensPage.states.error}><KpiCard {...base} label={he.kpi.expense} value={null} error={err} /></Variant>
    </Block>
  );
}

function Cards() {
  const over = { ...snap.plan, overspend: true, remainingBudget: -45000 };
  return (
    <>
      <Block title="SavingsCard">
        <Variant name={he.tokensPage.states.ready}><SavingsCard plan={snap.plan} /></Variant>
        <Variant name={he.savings.overrun}><SavingsCard plan={over} /></Variant>
        <Variant name={he.tokensPage.states.empty}><SavingsCard plan={{ ...snap.plan, configured: false }} /></Variant>
        <Variant name={he.tokensPage.states.loading}><SavingsCard plan={undefined} loading /></Variant>
      </Block>
      <Block title="CategoryBreakdown">
        <Variant name={he.tokensPage.states.ready}><CategoryBreakdown rows={snap.categoryBreakdown} selected="housing" onSelect={() => undefined} /></Variant>
        <Variant name={he.tokensPage.states.empty}><CategoryBreakdown rows={[]} /></Variant>
        <Variant name={he.tokensPage.states.error}><CategoryBreakdown rows={undefined} error={err} /></Variant>
      </Block>
      <Block title="WarningCard">
        <Variant name={he.tokensPage.states.ready}><WarningCard warnings={snap.warnings} onShowTransactions={() => undefined} /></Variant>
        <Variant name="clean"><WarningCard warnings={{ ...snap.warnings, duplicatePairs: 0, duplicates: [], subscriptionCount: 0, subscriptions: [], topIncreases: [] }} /></Variant>
        <Variant name="insufficient_history"><WarningCard warnings={{ ...snap.warnings, state: "insufficient_history", subscriptionCount: 0, subscriptions: [], topIncreases: [] }} /></Variant>
      </Block>
    </>
  );
}

function Lists() {
  return (
    <>
      <Block title="TopTenList">
        <Variant name={he.tokensPage.states.ready}><TopTenList items={snap.topExpenses} /></Variant>
        <Variant name={he.tokensPage.states.empty}><TopTenList items={[]} /></Variant>
      </Block>
      <Block title="Transactions">
        <Variant name="TransactionTable"><TransactionTable items={TXNS} /></Variant>
        <Variant name="TransactionCard"><TransactionCardList items={TXNS} /></Variant>
        <Variant name={he.tokensPage.states.loading}><TransactionTable items={undefined} loading /></Variant>
      </Block>
      <Block title="TrendChart">
        <Variant name={he.tokensPage.states.ready}><TrendChart points={snap.trend} /></Variant>
        <Variant name={he.tokensPage.states.empty}><TrendChart points={[]} /></Variant>
      </Block>
      <Block title="Patterns">
        <Variant name="EmptyState"><EmptyState title={he.states.emptyTitle} description={he.states.emptyImport} /></Variant>
        <Variant name="ErrorState"><ErrorState traceId={err.traceId} onRetry={err.onRetry} /></Variant>
        <Variant name="CoverageNotice"><CoverageNotice partial start={snap.coverage.start} end={snap.coverage.end} /></Variant>
        <Variant name="DataStatus">
          <div className="flex flex-col gap-2">
            <DataStatus state="ok" asOf={snap.asOf} lastAttemptUtc="2026-12-15T09:30:00Z" demo bankOff />
            <DataStatus state="stale" asOf={snap.asOf} />
            <DataStatus state="syncing" />
            <DataStatus state="failed" lastAttemptUtc="2026-12-15T09:30:00Z" />
          </div>
        </Variant>
      </Block>
    </>
  );
}

function Gallery() {
  return <div className="flex flex-col gap-8 rounded-lg bg-canvas p-4 text-fg md:p-6"><Kpis /><Cards /><Lists /></div>;
}

export default function ComponentsPage() {
  const { theme, setTheme, privacy, setPrivacy } = useTheme();
  const [dark, setDark] = useState(true);
  return (
    <main className="mx-auto flex max-w-300 flex-col gap-6 p-4 md:p-8">
      <h1 className="text-h1 font-bold">{he.tokensPage.componentsTitle}</h1>
      <div className="flex flex-wrap items-center gap-4">
        <Tabs value={theme} onValueChange={(v) => setTheme(v as ThemeChoice)}>
          <TabsList aria-label={he.theme.toggleLabel}>
            <TabsTrigger value="light">{he.theme.light}</TabsTrigger>
            <TabsTrigger value="dark">{he.theme.dark}</TabsTrigger>
          </TabsList>
        </Tabs>
        <label className="flex items-center gap-2 text-label"><Switch checked={privacy} onCheckedChange={setPrivacy} />{he.privacy.toggleLabel}</label>
        <label className="flex items-center gap-2 text-label"><Switch checked={dark} onCheckedChange={setDark} />{he.tokensPage.darkPreview}</label>
      </div>
      <Gallery />
      {dark ? <div className="dark"><Gallery /></div> : null}
    </main>
  );
}
