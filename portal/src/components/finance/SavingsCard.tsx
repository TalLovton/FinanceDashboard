import { cn } from "@/lib/utils";
import { he } from "@/copy/he";
import { Card, CardState, Money, type AsyncProps } from "@/design-system/patterns";
import { Progress } from "@/design-system/primitives/progress";
import type { PlanSnapshot } from "@/models";

export interface SavingsCardProps extends AsyncProps {
  plan: PlanSnapshot | undefined;
}

function Row({ label, children, strong }: { label: string; children: React.ReactNode; strong?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-2">
      <dt className="text-body-sm text-fg-muted">{label}</dt>
      <dd className={cn("text-body", strong && "font-semibold")}>{children}</dd>
    </div>
  );
}

function Amount({ agorot }: { agorot: number | null | undefined }) {
  return agorot === null || agorot === undefined ? <span className="text-fg-muted">{he.savings.unknown}</span> : <Money agorot={agorot} />;
}

export function SavingsCard({ plan, loading, error }: SavingsCardProps) {
  const configured = plan?.configured === true;
  const over = plan?.overspend === true;
  const target = plan?.savingsTarget ?? null;
  const saved = plan?.confirmedSavings ?? null;
  return (
    <Card title={he.savings.title}>
      <CardState loading={loading} error={error} empty={!configured} emptyTitle={he.savings.notConfigured}>
        <dl className="flex flex-col gap-2">
          <Row label={he.savings.plannedIncome}><Amount agorot={plan?.plannedIncome} /></Row>
          <Row label={he.savings.target}><Amount agorot={target} /></Row>
          <Row label={he.savings.budget}><Amount agorot={plan?.plannedBudget} /></Row>
          <Row label={over ? he.savings.overrun : he.savings.remaining} strong>
            <span className={cn(over && "text-overrun")} data-state={over ? "overrun" : "ok"}>
              <Amount agorot={plan?.remainingBudget} />
            </span>
          </Row>
        </dl>
        {target !== null && target > 0 && saved !== null ? (
          <Progress value={saved} max={target} tone="savings" aria-label={he.savings.progressLabel} />
        ) : null}
        <dl className="flex flex-col gap-2">
          <Row label={he.savings.progress}><Amount agorot={saved} /></Row>
          <Row label={he.savings.gap}><Amount agorot={plan?.savingsGap} /></Row>
        </dl>
        <dl className="flex flex-col gap-2">
          <Row label={he.savings.actualIncome}><Amount agorot={plan?.actualIncome} /></Row>
          <Row label={he.savings.incomeVsPlan}>
            {plan?.incomeVsPlan === null || plan?.incomeVsPlan === undefined ? <Amount agorot={null} /> : <Money agorot={plan.incomeVsPlan} explicitPlus />}
          </Row>
          <Row label={he.savings.surplus}><Amount agorot={plan?.accountingSurplus} /></Row>
        </dl>
        <p className="text-caption text-fg-muted">{he.savings.caption}</p>
        <p className="text-caption text-fg-muted">{he.savings.surplusNote}</p>
      </CardState>
    </Card>
  );
}
