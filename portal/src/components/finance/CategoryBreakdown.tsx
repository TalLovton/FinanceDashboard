import { useState } from "react";
import { cn } from "@/lib/utils";
import { he } from "@/copy/he";
import { categoryBgClass } from "@/design-system/charts/chartPalette";
import { Card, CardState, Money, Pct, type AsyncProps } from "@/design-system/patterns";
import { Button } from "@/design-system/primitives/button";
import type { CategoryRow } from "@/models";
import { pctTenthsToCssWidth } from "@/utils/money";
import { categoryLabel } from "./txnDisplay";

export interface CategoryBreakdownProps extends AsyncProps {
  rows: readonly CategoryRow[] | undefined;
  selected?: string;
  /** Filters the transaction list (the page decides what that means). */
  onSelect?: (category: string | undefined) => void;
}

interface BarsProps extends Pick<CategoryBreakdownProps, "selected" | "onSelect"> {
  rows: readonly CategoryRow[];
}

function Bars({ rows, selected, onSelect }: BarsProps) {
  return (
    <ul className="flex flex-col gap-1">
      {rows.map((r) => (
        <li key={r.category}>
          <button
            type="button"
            aria-pressed={selected === r.category}
            onClick={() => onSelect?.(selected === r.category ? undefined : r.category)}
            className={cn("flex min-h-11 w-full flex-col justify-center gap-1 rounded-sm px-2 text-start hover:bg-subtle", selected === r.category && "bg-subtle")}
          >
            <span className="flex items-baseline justify-between gap-2 text-body-sm">
              <span>{categoryLabel(r.category)}</span>
              <span className="flex gap-2">
                <Money agorot={r.amountAgorot} className="font-medium" />
                {r.pctTenths === null ? null : <Pct tenths={r.pctTenths} className="text-fg-muted" />}
              </span>
            </span>
            {r.pctTenths !== null && r.pctTenths > 0 ? (
              <span aria-hidden="true" className="block h-2 rounded-full bg-subtle">
                <span className={cn("block h-2 rounded-full", categoryBgClass(r.category))} style={{ width: pctTenthsToCssWidth(r.pctTenths) }} />
              </span>
            ) : null}
          </button>
        </li>
      ))}
    </ul>
  );
}

function DataTable({ rows }: { rows: readonly CategoryRow[] }) {
  return (
    <table className="w-full text-body-sm">
      <caption className="sr-only">{he.breakdown.title}</caption>
      <thead>
        <tr className="text-start text-fg-muted">
          <th scope="col" className="py-2 text-start font-medium">{he.breakdown.category}</th>
          <th scope="col" className="py-2 text-start font-medium">{he.breakdown.amount}</th>
          <th scope="col" className="py-2 text-start font-medium">{he.breakdown.share}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.category} className="border-t border-line">
            <th scope="row" className="py-2 text-start font-normal">{categoryLabel(r.category)}</th>
            <td className="py-2"><Money agorot={r.amountAgorot} /></td>
            <td className="py-2">{r.pctTenths === null ? "" : <Pct tenths={r.pctTenths} />}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function CategoryBreakdown({ rows, selected, onSelect, loading, error }: CategoryBreakdownProps) {
  const [asTable, setAsTable] = useState(false);
  // Largest first; a comparison, not arithmetic on amounts.
  const sorted = [...(rows ?? [])].sort((a, b) => Number(b.amountAgorot > a.amountAgorot) - Number(b.amountAgorot < a.amountAgorot));
  return (
    <Card
      title={he.breakdown.title}
      action={sorted.length > 0 ? <Button variant="ghost" size="sm" aria-pressed={asTable} onClick={() => setAsTable((v) => !v)}>{asTable ? he.breakdown.showChart : he.breakdown.showTable}</Button> : undefined}
    >
      <CardState loading={loading} error={error} empty={sorted.length === 0} emptyTitle={he.breakdown.empty}>
        {asTable ? <DataTable rows={sorted} /> : <Bars rows={sorted} selected={selected} onSelect={onSelect} />}
      </CardState>
    </Card>
  );
}
