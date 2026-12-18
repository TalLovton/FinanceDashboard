import { useMemo, useState } from "react";
import { he } from "@/copy/he";
import { Card, CardState, ErrorState } from "@/design-system/patterns";
import { Button } from "@/design-system/primitives/button";
import { ConfirmDialog } from "@/design-system/primitives/dialog";
import { CurrencyInput } from "@/design-system/primitives/currency-input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/design-system/primitives/select";
import { useDashboardData } from "@/hooks/DashboardContext";
import { usePlan, type UsePlan } from "@/hooks/usePlan";
import { formatMonth } from "@/utils/dates";
import { nextMonth } from "@/utils/months";

interface PlanFormProps {
  plan: UsePlan["plan"];
  saving: boolean;
  onSave: (income: number, target: number, allowDeficit: boolean) => void;
  monthField: React.ReactNode;
}

/** Remounted (via `key`) whenever the server's plan for the month changes, so it always starts from server values. */
function PlanForm({ plan, saving, onSave, monthField }: PlanFormProps) {
  const [income, setIncome] = useState<number | null>(plan?.configured ? plan.plannedIncome ?? null : null);
  const [target, setTarget] = useState<number | null>(plan?.configured ? plan.savingsTarget ?? null : null);
  const [confirmDeficit, setConfirmDeficit] = useState(false);
  const valid = income !== null && target !== null;

  function submit(): void {
    if (income === null || target === null) return;
    if (target > income) setConfirmDeficit(true); // a comparison only; the server owns the budget math
    else onSave(income, target, false);
  }

  return (
    <form className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); submit(); }}>
      {monthField}
      <label className="flex flex-col gap-1 text-body-sm">
        {he.planPage.income}
        <CurrencyInput value={income} onValueChange={setIncome} />
      </label>
      <label className="flex flex-col gap-1 text-body-sm">
        {he.planPage.target}
        <CurrencyInput value={target} onValueChange={setTarget} />
      </label>
      {!valid ? <p className="text-caption text-fg-muted">{he.planPage.invalid}</p> : null}
      <p className="text-caption text-fg-muted">{he.planPage.note}</p>
      <p className="text-caption text-fg-muted">
        {plan?.configured && plan.effectiveMonth ? `${he.planPage.effectiveNow} ${formatMonth(plan.effectiveMonth)}. ` : `${he.planPage.none}. `}
        {he.planPage.closedUnchanged}
      </p>
      <div><Button type="submit" disabled={!valid || saving}>{he.planPage.save}</Button></div>
      <ConfirmDialog open={confirmDeficit} onOpenChange={setConfirmDeficit} title={he.planPage.deficitTitle}
        description={he.planPage.deficitBody} confirmLabel={he.planPage.deficitConfirm}
        onConfirm={() => income !== null && target !== null && onSave(income, target, true)} />
    </form>
  );
}

export default function PlanPage() {
  const dash = useDashboardData();
  const options = useMemo(() => {
    const last = dash.months[dash.months.length - 1];
    return last ? [...dash.months, nextMonth(last)] : [];
  }, [dash.months]);
  const [month, setMonth] = useState<string | undefined>();
  const current = month ?? dash.data?.month ?? dash.months[dash.months.length - 1];
  const { plan, loading, loadError, saving, saveError, saved, save } = usePlan(current, dash.reload);

  if (loadError) return <ErrorState message={loadError.message} traceId={loadError.traceId} />;
  const monthField = (
    <label className="flex flex-col gap-1 text-body-sm">
      {he.planPage.month}
      <Select value={current ?? ""} onValueChange={setMonth}>
        <SelectTrigger aria-label={he.planPage.month} className="w-48"><SelectValue placeholder={he.select.placeholder} /></SelectTrigger>
        <SelectContent>{[...options].reverse().map((m) => <SelectItem key={m} value={m}>{formatMonth(m)}</SelectItem>)}</SelectContent>
      </Select>
    </label>
  );
  const formKey = `${current}|${plan?.configured}|${plan?.plannedIncome}|${plan?.savingsTarget}`;
  return (
    <div className="flex max-w-xl flex-col gap-4">
      <Card title={he.planPage.title}>
        <CardState loading={loading}>
          <PlanForm key={formKey} plan={plan} saving={saving} monthField={monthField}
            onSave={(plannedIncomeAgorot, savingsTargetAgorot, allowDeficit) => void save({ plannedIncomeAgorot, savingsTargetAgorot, allowDeficit })} />
        </CardState>
        <div aria-live="polite">
          {saved ? <p className="text-body-sm font-medium">{he.planPage.saved}. {he.planPage.appliesFrom} {formatMonth(saved.effectiveMonth)}.</p> : null}
          {saveError ? <p role="alert" className="text-body-sm text-danger">{saveError.message}{saveError.traceId ? ` (${he.common.traceId}: ${saveError.traceId})` : ""}</p> : null}
        </div>
      </Card>
    </div>
  );
}
