import { ArrowDown, ArrowRight, ArrowUp, Info } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { he } from "@/copy/he";
import { Card, CardState, Money, Pct, type AsyncProps } from "@/design-system/patterns";
import { Badge } from "@/design-system/primitives/badge";
import { Button } from "@/design-system/primitives/button";
import { Drawer, DrawerContent, DrawerDescription, DrawerTitle, DrawerTrigger } from "@/design-system/primitives/drawer";
import { Skeleton } from "@/design-system/primitives/skeleton";
import { deltaMeaning, TONE_CLASS, type DeltaKind } from "./delta";

export interface KpiExplanation {
  /** The rule in words (copy/he.ts). */
  formula: string;
  /** The period the number covers, already formatted. */
  period: string;
  /** Opens the transactions behind the number (the page applies the filter). */
  onShowTransactions?: () => void;
}

export interface KpiCardProps extends AsyncProps {
  label: string;
  /** Integer agorot, or null when the source gave no value (never shown as zero). */
  value: number | null;
  unknownText?: string;
  explicitPlus?: boolean;
  unit?: string;
  /** Tenths of a percent from the API; null means there is no comparison basis. */
  deltaTenths?: number | null;
  deltaKind?: DeltaKind;
  period: string;
  /** Household-level or filtered, so a household figure is never mistaken for a filtered one. */
  scope?: string;
  partial?: boolean;
  explanation: KpiExplanation;
}

function Delta({ tenths, kind }: { tenths: number | null | undefined; kind: DeltaKind }) {
  if (tenths === undefined) return null;
  if (tenths === null) return <p className="text-caption text-fg-muted">{he.states.noBaseline}</p>;
  const m = deltaMeaning(kind, tenths);
  const Arrow = m.arrow === "up" ? ArrowUp : m.arrow === "down" ? ArrowDown : ArrowRight;
  return (
    <p className={cn("flex items-center gap-1 text-body-sm font-medium", TONE_CLASS[m.tone])}>
      <Arrow aria-hidden="true" className="size-4" />
      <Pct tenths={tenths} explicitPlus />
      <span>{m.word}</span>
    </p>
  );
}

function HowCalculated({ label, explanation }: { label: string; explanation: KpiExplanation }) {
  return (
    <Drawer>
      <DrawerTrigger asChild>
        <Button variant="ghost" size="sm" aria-label={`${he.kpi.howCalculated}: ${label}`}>
          <Info aria-hidden="true" />
          {he.kpi.howCalculated}
        </Button>
      </DrawerTrigger>
      <DrawerContent side="bottom">
        <DrawerTitle className="text-h3 font-semibold">{label}</DrawerTitle>
        <DrawerDescription className="sr-only">{he.kpi.howCalculated}</DrawerDescription>
        <dl className="flex flex-col gap-3 text-body-sm">
          <div><dt className="font-medium">{he.kpi.formula}</dt><dd className="text-fg-muted">{explanation.formula}</dd></div>
          <div><dt className="font-medium">{he.kpi.period}</dt><dd className="text-fg-muted">{explanation.period}</dd></div>
        </dl>
        {explanation.onShowTransactions ? (
          <Button variant="secondary" onClick={explanation.onShowTransactions}>{he.kpi.showTransactions}</Button>
        ) : null}
      </DrawerContent>
    </Drawer>
  );
}

export function KpiCard(props: KpiCardProps) {
  const { label, value, unknownText = he.states.noBaseline, explicitPlus, unit, deltaTenths, deltaKind = "spend", period, scope, partial, explanation, loading, error } = props;
  const skeleton: ReactNode = <><Skeleton className="h-9 w-32" /><Skeleton className="h-4 w-24" /></>;
  return (
    <Card title={label} action={partial ? <Badge variant="warning">{he.states.partialTitle}</Badge> : undefined}>
      <CardState loading={loading} error={error} skeleton={skeleton}>
        {value === null ? (
          <p className="text-h3 font-semibold text-fg-muted">{unknownText}</p>
        ) : (
          <p className={cn("text-kpi font-bold md:text-kpi", value < 0 && "text-warning-fg")}>
            <Money agorot={value} explicitPlus={explicitPlus} />
            {unit ? <span className="ms-1 text-body-sm font-normal text-fg-muted">{unit}</span> : null}
          </p>
        )}
        <Delta tenths={deltaTenths} kind={deltaKind} />
        <p className="text-caption text-fg-muted">{period}{scope ? ` · ${scope}` : ""}</p>
        <HowCalculated label={label} explanation={explanation} />
      </CardState>
    </Card>
  );
}
